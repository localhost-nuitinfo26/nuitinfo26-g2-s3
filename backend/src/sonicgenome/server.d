/// Serveur HTTP minimal : API JSON + fichiers statiques du dossier frontend.
module sonicgenome.server;

import core.thread : Thread;
import core.time : dur;

import std.algorithm.searching : canFind, startsWith;
import std.array : split;
import std.conv : ConvException, to;
import std.file : exists, isFile, read;
import std.format : format;
import std.socket;
import std.stdio : stderr, writeln;
import std.string : indexOf, strip;
import std.uri : decodeComponent;

import MusicEngine;

struct Request
{
    string method;
    string path;
    string[string] query;
}

struct Response
{
    int status = 200;
    string contentType = "application/json; charset=utf-8";
    ubyte[] body_;
}

// ---------------------------------------------------------------- parsing

/// "a=1&b=2" -> ["a":"1","b":"2"]
string[string] parseQuery(string qs)
{
    string[string] result;
    if (qs.length == 0)
        return result;
    foreach (pair; qs.split("&"))
    {
        immutable eq = pair.indexOf('=');
        if (eq < 0)
            result[decodeComponent(pair)] = "";
        else
            result[decodeComponent(pair[0 .. eq])] = decodeComponent(pair[eq + 1 .. $]);
    }
    return result;
}

/// Premiere ligne HTTP : "GET /api/generate?x=1 HTTP/1.1"
bool parseRequestLine(string line, out Request req)
{
    auto parts = line.strip().split(" ");
    if (parts.length < 2)
        return false;
    req.method = parts[0];
    immutable target = parts[1];
    immutable q = target.indexOf('?');
    if (q < 0)
    {
        req.path = target;
    }
    else
    {
        req.path = target[0 .. q];
        req.query = parseQuery(target[q + 1 .. $]);
    }
    return true;
}

unittest
{
    Request r;
    assert(parseRequestLine("GET /api/generate?emotion=joy&seed=42 HTTP/1.1", r));
    assert(r.method == "GET");
    assert(r.path == "/api/generate");
    assert(r.query["emotion"] == "joy");
    assert(r.query["seed"] == "42");

    assert(parseRequestLine("GET / HTTP/1.1", r));
    assert(r.path == "/");
    assert(r.query.length == 0);

    assert(!parseRequestLine("", r));
}

// ---------------------------------------------------------------- helpers

private ubyte[] bytes(string s)
{
    return cast(ubyte[]) s.dup;
}

private Response jsonResponse(int status, string json)
{
    Response r;
    r.status = status;
    r.body_ = bytes(json);
    return r;
}

private Response errorResponse(int status, string message)
{
    return jsonResponse(status, `{"error":"` ~ message ~ `"}`);
}

private T param(T)(in string[string] q, string key, T fallback)
{
    if (auto v = key in q)
        return (*v).to!T;
    return fallback;
}

private uint clampBars(uint b)
{
    return b < 1 ? 1 : (b > 16 ? 16 : b);
}

// ---------------------------------------------------------------- API

/// Logique des routes /api/* (separee du reseau pour etre testable).
Response handleApi(in Request req)
{
    Engine engine;

    try
    {
        switch (req.path)
        {
        case "/api/health":
            return jsonResponse(200, `{"status":"ok"}`);

        case "/api/generate":
        {
            immutable emotion = param(req.query, "emotion", Emotion.joy);
            immutable seed = param!ulong(req.query, "seed", 42);
            immutable intensity = param(req.query, "intensity", 0.5);
            immutable bars = param!uint(req.query, "bars", 4);
            auto c = engine.generate(emotion, seed, intensity, clampBars(bars));
            return jsonResponse(200, c.toJson());
        }

        case "/api/remix":
        {
            // L'original est regenere de facon deterministe.
            immutable emotion = param(req.query, "emotion", Emotion.joy);
            immutable seed = param!ulong(req.query, "seed", 42);
            immutable intensity = param(req.query, "intensity", 0.5);
            immutable bars = param!uint(req.query, "bars", 4);
            immutable newSeed = param!ulong(req.query, "newSeed", seed + 1);
            immutable amount = param(req.query, "amount", 0.5);

            auto original = engine.generate(emotion, seed, intensity, clampBars(bars));
            auto mixed = engine.remix(original, newSeed, amount);
            return jsonResponse(200, mixed.toJson());
        }

        default:
            return errorResponse(404, "route inconnue");
        }
    }
    catch (ConvException)
    {
        return errorResponse(400, "parametre invalide");
    }
}

unittest
{
    Request r;
    parseRequestLine("GET /api/generate?emotion=energy&seed=7 HTTP/1.1", r);
    auto a = handleApi(r);
    auto b = handleApi(r);
    assert(a.status == 200);
    assert(a.body_ == b.body_); // deterministe

    parseRequestLine("GET /api/generate?emotion=nimportequoi HTTP/1.1", r);
    assert(handleApi(r).status == 400);

    parseRequestLine("GET /api/inconnue HTTP/1.1", r);
    assert(handleApi(r).status == 404);

    parseRequestLine("GET /api/remix?emotion=calm&seed=3&amount=0.7 HTTP/1.1", r);
    auto m = handleApi(r);
    assert(m.status == 200);
    assert((cast(string) m.body_).canFind(`"emotion":"calm"`));
}

// ---------------------------------------------------------------- fichiers statiques

private bool endsWith2(string s, string suffix)
{
    return s.length >= suffix.length && s[$ - suffix.length .. $] == suffix;
}

private string mimeFor(string path)
{
    if (path.endsWith2(".html")) return "text/html; charset=utf-8";
    if (path.endsWith2(".js"))   return "text/javascript; charset=utf-8";
    if (path.endsWith2(".css"))  return "text/css; charset=utf-8";
    if (path.endsWith2(".svg"))  return "image/svg+xml";
    if (path.endsWith2(".png"))  return "image/png";
    if (path.endsWith2(".json")) return "application/json; charset=utf-8";
    return "application/octet-stream";
}

Response handleStatic(string publicDir, string urlPath)
{
    // Securite : pas de remontee de repertoire
    if (urlPath.canFind(".."))
        return errorResponse(403, "interdit");

    immutable rel = urlPath == "/" ? "/index.html" : urlPath;
    immutable full = publicDir ~ rel;

    Response r;
    if (!exists(full) || !isFile(full))
    {
        r.status = 404;
        r.contentType = "text/plain; charset=utf-8";
        r.body_ = bytes("404 - introuvable");
        return r;
    }

    r.contentType = mimeFor(full);
    r.body_ = cast(ubyte[]) read(full);
    return r;
}

unittest
{
    assert(handleStatic("../frontend", "/../secret").status == 403);
    assert(mimeFor("a.css") == "text/css; charset=utf-8");
    assert(mimeFor("x.bin") == "application/octet-stream");
}

// ---------------------------------------------------------------- reseau

// ---------------------------------------------------------------- reseau

private string statusText(int code)
{
    switch (code)
    {
    case 200: return "OK";
    case 204: return "No Content";
    case 400: return "Bad Request";
    case 403: return "Forbidden";
    case 404: return "Not Found";
    default:  return "Internal Server Error";
    }
}

private void sendResponse(Socket client, Response r)
{
    immutable head = format(
        "HTTP/1.1 %d %s\r\n" ~
        "Content-Type: %s\r\n" ~
        "Content-Length: %d\r\n" ~
        "Access-Control-Allow-Origin: *\r\n" ~
        "Cache-Control: no-store\r\n" ~
        "Connection: close\r\n\r\n",
        r.status, statusText(r.status), r.contentType, r.body_.length);

    client.send(cast(ubyte[]) head.dup);
    size_t sent = 0;
    while (sent < r.body_.length)
    {
        immutable n = client.send(r.body_[sent .. $]);
        if (n == Socket.ERROR || n == 0)
            break;
        sent += n;
    }
}

/// Lit jusqu'a la fin des en-tetes HTTP (ligne vide), retourne la premiere ligne.
private string readRequestLine(Socket client)
{
    ubyte[4096] buf;
    string data;
    while (data.length < 16_384)
    {
        immutable n = client.receive(buf[]);
        if (n == Socket.ERROR || n <= 0)
            break;
        data ~= cast(string) buf[0 .. n].idup;
        if (data.canFind("\r\n\r\n"))
            break;
    }
    immutable eol = data.indexOf("\r\n");
    return eol < 0 ? data : data[0 .. eol];
}

/// Ferme proprement une connexion (le try/catch est ici, pas dans un scope(exit)).
private void closeClient(Socket client)
{
    try
    {
        client.shutdown(SocketShutdown.BOTH);
    }
    catch (Exception)
    {
    }
    client.close();
}

/// Traite une connexion : lit la requete, repond, ferme.
private void handleClient(Socket client, string publicDir)
{
    scope (exit)
        closeClient(client);

    try
    {
        // Evite qu'une connexion silencieuse bloque indefiniment
        client.setOption(SocketOptionLevel.SOCKET, SocketOption.RCVTIMEO, dur!"seconds"(5));

        Request req;
        if (!parseRequestLine(readRequestLine(client), req))
        {
            sendResponse(client, errorResponse(400, "requete invalide"));
            return;
        }

        if (req.method == "OPTIONS")
        {
            Response r;
            r.status = 204;
            sendResponse(client, r);
            return;
        }

        if (req.method != "GET")
        {
            sendResponse(client, errorResponse(400, "methode non supportee"));
            return;
        }

        auto resp = req.path.startsWith("/api/")
            ? handleApi(req)
            : handleStatic(publicDir, req.path);
        sendResponse(client, resp);
    }
    catch (Exception e)
    {
        stderr.writeln("erreur: ", e.msg);
    }
}

/// Un thread par connexion (fonction separee pour que chaque thread ait son propre `client`).
private void spawnHandler(Socket client, string publicDir)
{
    auto t = new Thread({ handleClient(client, publicDir); });
    t.start();
}

/// Lance le serveur (boucle infinie).
void serve(ushort port, string publicDir = "../frontend")
{
    auto listener = new TcpSocket();
    listener.setOption(SocketOptionLevel.SOCKET, SocketOption.REUSEADDR, true);
    listener.bind(new InternetAddress("0.0.0.0", port));
    listener.listen(64);
    writeln("Sonic Genome : http://localhost:", port);

    while (true)
    {
        auto client = listener.accept();
        spawnHandler(client, publicDir);
    }
}