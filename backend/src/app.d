/// Point d'entree.
///   dub run                          -> serveur (port 8080, ou variable PORT)
///   dub run -- --port 3000           -> serveur sur un autre port
///   dub run -- --cli sadness 42 0.6  -> affiche une composition en JSON
module app;

import std.conv : ConvException, to;
import std.process : environment;
import std.stdio : stderr, writeln;

import MusicEngine;
import sonicgenome.server;

int main(string[] args)
{
    try
    {
        if (args.length > 1 && args[1] == "--cli")
        {
            Emotion emotion = args.length > 2 ? args[2].to!Emotion : Emotion.joy;
            ulong seed = args.length > 3 ? args[3].to!ulong : 42;
            double intensity = args.length > 4 ? args[4].to!double : 0.5;

            Engine engine;
            writeln(engine.generate(emotion, seed, intensity).toJson());
            return 0;
        }

        ushort port = 8080;
        immutable envPort = environment.get("PORT", "");
        if (envPort.length > 0)
            port = envPort.to!ushort;
        if (args.length > 2 && args[1] == "--port")
            port = args[2].to!ushort;

        serve(port);
    }
    catch (ConvException)
    {
        stderr.writeln("Usage: sonicgenome [--port N] | --cli [emotion] [graine] [intensite]");
        return 1;
    }
    return 0;
}