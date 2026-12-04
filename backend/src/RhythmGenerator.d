/// RhythmGenerator : genere un motif de batterie (Smart Beat) selon les parametres.
module RhythmGenerator;

import EmotionMapper;
import PatternEngine;
import RandomGen;

DrumPattern generateDrums(in MusicParams p, ref Rng rng)
{
    DrumPattern d;

    // --- Grosse caisse ---
    if (p.fourOnFloor)
    {
        foreach (size_t i; 0 .. stepsPerBar)
        {
            if (i % 4 == 0)
                d.steps[Track.kick][i] = 115;
        }
    }
    else
    {
        d.steps[Track.kick][0] = 120;
        if (p.density > 0.45)
            d.steps[Track.kick][8] = 105;
    }

    // Coups syncopes (hors temps)
    static immutable size_t[6] offbeats = [3, 6, 7, 10, 11, 14];
    foreach (i; offbeats)
    {
        if (d.steps[Track.kick][i] == 0 && rng.chance(p.syncopation * 0.3))
            d.steps[Track.kick][i] = 90;
    }

    // --- Caisse claire ---
    if (p.bpm < 90)
    {
        // "half-time" pour les tempos lents
        d.steps[Track.snare][8] = 110;
    }
    else
    {
        d.steps[Track.snare][4] = 110;
        d.steps[Track.snare][12] = 110;
    }
    if (rng.chance(p.syncopation * 0.4))
        d.steps[Track.snare][15] = 45; // ghost note

    // --- Charleston ---
    immutable size_t stride = p.density > 0.65 ? 1 : 2;
    foreach (size_t i; 0 .. stepsPerBar)
    {
        if (i % stride != 0)
            continue;
        immutable bool onBeat = (i % 4 == 0);
        if (!onBeat && rng.chance((1.0 - p.density) * 0.35))
            continue;
        d.steps[Track.hat][i] = cast(ubyte)(onBeat ? 100 : 65);
    }

    // --- Clap : double la caisse claire ---
    foreach (i; [4, 12])
    {
        if (rng.chance(0.35 + 0.5 * p.density))
            d.steps[Track.clap][i] = 100;
    }
    if (rng.chance(p.syncopation * 0.5))
        d.steps[Track.clap][14] = 70;

    // --- Tom : petit fill en fin de mesure ---
    if (rng.chance(0.25 + 0.4 * p.density))
    {
        static immutable size_t[4] fill = [11, 13, 14, 15];
        foreach (i; fill)
        {
            if (rng.chance(0.6))
                d.steps[Track.tom][i] = cast(ubyte)(80 + rng.below(30));
        }
    }

    // --- Ride : contretemps quand le morceau est assez dense ---
    if (p.density > 0.45)
    {
        foreach (size_t i; 0 .. stepsPerBar)
        {
            if (i % 4 == 2 && rng.chance(0.8))
                d.steps[Track.ride][i] = 75;
        }
    }

    // --- Perc : touches eparses hors temps ---
    foreach (size_t i; 0 .. stepsPerBar)
    {
        if (i % 4 != 0 && rng.chance(p.syncopation * 0.18))
            d.steps[Track.perc][i] = cast(ubyte)(60 + rng.below(40));
    }

    // --- Bass (AI_BASS) : suit la grosse caisse, plus dense si le morceau l'est ---
    foreach (size_t i; 0 .. stepsPerBar)
    {
        if (d.steps[Track.kick][i] > 0)
            d.steps[Track.bass][i] = 110;
        else if (p.density > 0.65)
            d.steps[Track.bass][i] = 70;
        else if (i % 2 == 0 && rng.chance(0.3 + 0.4 * p.density))
            d.steps[Track.bass][i] = 80;
    }

    return d;
}

unittest
{
    foreach (e; [Emotion.joy, Emotion.sadness, Emotion.energy, Emotion.calm,
            Emotion.mystery, Emotion.tension])
    {
        auto p = mapEmotion(e);
        foreach (ulong seed; 1 .. 20)
        {
            auto rng = Rng(seed);
            auto d = generateDrums(p, rng);
            // Un beat doit toujours avoir un kick au temps 1 et une caisse claire
            assert(d.isActive(Track.kick, 0));
            assert(d.hits(Track.snare) >= 1);
            assert(d.hits(Track.hat) >= 1);
        }
    }

    // four-on-the-floor : kick sur chaque temps
    auto pe = mapEmotion(Emotion.energy);
    auto r = Rng(5);
    auto d = generateDrums(pe, r);
    foreach (i; [0, 4, 8, 12])
        assert(d.isActive(Track.kick, i));

    // Determinisme : meme graine => meme motif
    auto r1 = Rng(99);
    auto r2 = Rng(99);
    assert(generateDrums(pe, r1) == generateDrums(pe, r2));
}