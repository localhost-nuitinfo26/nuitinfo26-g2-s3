/// MusicEngine : orchestre les modules et expose generate / remix / toJson.
module MusicEngine;

import std.algorithm.comparison : clamp;

public import EmotionMapper;
public import PatternEngine;
public import MelodyGenerator;
import RhythmGenerator;
import RandomGen;

/// Une composition complete : parametres + batterie (1 mesure, bouclee) + melodie.
struct Composition
{
    Emotion emotion;
    ulong seed;
    uint bars = 4;
    double intensity = 0.5;
    MusicParams params;
    DrumPattern drums;
    Note[] melody;
}

struct Engine
{
    /// Genere une composition a partir d'une emotion et d'une graine.
    Composition generate(Emotion emotion, ulong seed, double intensity = 0.5, uint bars = 4)
    {
        Composition c;
        c.emotion = emotion;
        c.seed = seed;
        c.bars = bars < 1 ? 1 : bars;
        c.intensity = intensity;
        c.params = mapEmotion(emotion, intensity);

        auto rng = Rng(seed);
        c.drums = generateDrums(c.params, rng);
        c.melody = generateMelody(c.params, c.bars, rng);
        return c;
    }

    /// Remix : garde l'identite (gamme, tempo) et renouvelle une partie du contenu.
    /// amount = 0 : copie identique ; amount = 1 : tout est regenere.
    Composition remix(in Composition src, ulong newSeed, double amount = 0.5)
    {
        immutable double a = clamp(amount, 0.0, 1.0);

        Composition c;
        c.emotion = src.emotion;
        c.bars = src.bars;
        c.intensity = src.intensity;
        c.params = src.params;
        c.seed = newSeed;

        auto rng = Rng(newSeed);

        // Batterie (8 pistes, dont la basse) : chaque pas est remplace avec la probabilite `a`
        auto freshDrums = generateDrums(c.params, rng);
        c.drums = src.drums;
        foreach (t; 0 .. trackCount)
        {
            foreach (i; 0 .. stepsPerBar)
            {
                if (rng.chance(a))
                    c.drums.steps[t][i] = freshDrums.steps[t][i];
            }
        }

        // Melodie : on garde le debut de l'original, la suite est nouvelle
        auto freshMelody = generateMelody(c.params, c.bars, rng);
        immutable uint total = c.bars * stepsPerBar;
        immutable uint anchor = cast(uint)((1.0 - a) * total);

        foreach (n; src.melody)
        {
            if (n.start < anchor)
            {
                Note k = n;
                if (k.start + k.length > anchor)
                    k.length = anchor - k.start;
                c.melody ~= k;
            }
        }
        foreach (n; freshMelody)
        {
            if (n.start >= anchor)
                c.melody ~= n;
        }
        return c;
    }
}

/// Serialisation JSON simple, consommee par l'interface web.
string toJson(in Composition c)
{
    import std.array : appender;
    import std.format : formattedWrite;

    auto w = appender!string();
    w.formattedWrite(`{"emotion":"%s","seed":%s,"bars":%s,"bpm":%s,"scale":"%s","rootNote":%s,"swing":%s,"density":%s,`,
        c.emotion, c.seed, c.bars, c.params.bpm, c.params.scale,
        c.params.rootNote, c.params.swing, c.params.density);

    w.put(`"drums":{`);
    static immutable string[trackCount] names =
        ["kick", "snare", "hat", "clap", "tom", "ride", "perc", "bass"];
    foreach (t; 0 .. trackCount)
    {
        if (t > 0)
            w.put(',');
        w.formattedWrite(`"%s":[`, names[t]);
        foreach (i; 0 .. stepsPerBar)
        {
            if (i > 0)
                w.put(',');
            w.formattedWrite("%s", c.drums.steps[t][i]);
        }
        w.put(']');
    }
    w.put(`},"melody":[`);

    foreach (i, n; c.melody)
    {
        if (i > 0)
            w.put(',');
        w.formattedWrite(`{"pitch":%s,"start":%s,"length":%s,"velocity":%s}`,
            n.pitch, n.start, n.length, n.velocity);
    }
    w.put("]}");
    return w.data;
}

unittest
{
    Engine engine;

    // Determinisme
    auto a = engine.generate(Emotion.joy, 42);
    auto b = engine.generate(Emotion.joy, 42);
    assert(a.toJson() == b.toJson());

    // Des graines differentes donnent (au moins une fois) des melodies differentes
    bool differs = false;
    foreach (ulong s; 2 .. 20)
    {
        if (engine.generate(Emotion.joy, s).melody != a.melody)
            differs = true;
    }
    assert(differs);

    // Le nombre de mesures est respecte
    auto c = engine.generate(Emotion.calm, 7, 0.5, 8);
    foreach (n; c.melody)
        assert(n.start + n.length <= 8 * stepsPerBar);
}

unittest
{
    Engine engine;
    auto orig = engine.generate(Emotion.sadness, 10);

    // remix(0) : identique
    auto same = engine.remix(orig, 99, 0.0);
    assert(same.drums == orig.drums);
    assert(same.melody == orig.melody);

    // remix conserve l'identite musicale
    auto mixed = engine.remix(orig, 99, 0.6);
    assert(mixed.params.scale == orig.params.scale);
    assert(mixed.params.bpm == orig.params.bpm);
    assert(mixed.emotion == orig.emotion);

    // Les notes restent dans la duree totale
    foreach (n; mixed.melody)
        assert(n.start + n.length <= orig.bars * stepsPerBar);
}

unittest
{
    Engine engine;
    auto json = engine.generate(Emotion.energy, 1).toJson();
    assert(json[0] == '{');
    assert(json[$ - 1] == '}');

    import std.algorithm.searching : canFind;

    assert(json.canFind(`"kick":[`));
    assert(json.canFind(`"perc":[`));
    assert(json.canFind(`"bass":[`));
    assert(json.canFind(`"melody":[`));
    assert(json.canFind(`"emotion":"energy"`));
}