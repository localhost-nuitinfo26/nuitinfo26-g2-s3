module MelodyGenerator;

import std.algorithm.comparison : clamp;

import EmotionMapper;
import PatternEngine;
import RandomGen;

/// MelodyGenerator : genere une melodie (marche aleatoire sur une gamme).

/// Une note. start et length sont exprimes en pas de double-croche depuis le debut.
struct Note
{
    ubyte pitch;
    uint start;
    uint length;
    ubyte velocity;
}

private immutable ubyte[7] majorSteps = [0, 2, 4, 5, 7, 9, 11];
private immutable ubyte[7] minorSteps = [0, 2, 3, 5, 7, 8, 10];
private immutable ubyte[7] dorianSteps = [0, 2, 3, 5, 7, 9, 10];
private immutable ubyte[7] phrygianSteps = [0, 1, 3, 5, 7, 8, 10];
private immutable ubyte[5] pentatonicMinorSteps = [0, 3, 5, 7, 10];

/// Intervalles (en demi-tons depuis la tonique) d'une gamme.
immutable(ubyte)[] scaleIntervals(Scale s)
{
    final switch (s)
    {
    case Scale.major:
        return majorSteps[];
    case Scale.minor:
        return minorSteps[];
    case Scale.dorian:
        return dorianSteps[];
    case Scale.phrygian:
        return phrygianSteps[];
    case Scale.pentatonicMinor:
        return pentatonicMinorSteps[];
    }
}

private uint pickLength(in MusicParams p, ref Rng rng)
{
    static immutable uint[] fast = [1, 1, 2, 2, 4];
    static immutable uint[] slow = [2, 4, 4, 8];
    auto pool = p.density > 0.65 ? fast : slow;
    return pool[rng.below(cast(uint) pool.length)];
}

Note[] generateMelody(in MusicParams p, uint bars, ref Rng rng)
{
    Note[] notes;
    immutable iv = scaleIntervals(p.scale);
    immutable int n = cast(int) iv.length;
    immutable uint total = bars * stepsPerBar;

    int degree = 0; // degre de la gamme, sur deux octaves : 0 .. 2n-1
    uint step = 0;

    while (step < total)
    {
        uint len = pickLength(p, rng);
        if (step + len > total)
            len = total - step;

        // silence ?
        if (rng.chance((1.0 - p.density) * 0.4))
        {
            step += len;
            continue;
        }

        // Debut de mesure : on revient souvent a la tonique
        if (step % stepsPerBar == 0 && rng.chance(0.5))
        {
            degree = 0;
        }
        else
        {
            int delta = cast(int) rng.below(5) - 2;
            if (rng.chance(0.1))
                delta *= 2; // saut melodique occasionnel
            degree = clamp(degree + delta, 0, 2 * n - 1);
        }

        immutable int oct = degree / n;
        immutable int pitch = p.rootNote + 12 * oct + iv[degree % n];

        Note nt;
        nt.pitch = cast(ubyte) clamp(pitch, 0, 127);
        nt.start = step;
        nt.length = len;
        nt.velocity = cast(ubyte)(70 + rng.below(40));
        notes ~= nt;

        step += len;
    }
    return notes;
}

unittest
{
    foreach (e; [Emotion.joy, Emotion.sadness, Emotion.energy, Emotion.calm,
            Emotion.mystery, Emotion.tension])
    {
        auto p = mapEmotion(e);
        immutable iv = scaleIntervals(p.scale);
        immutable uint bars = 4;

        foreach (ulong seed; 1 .. 20)
        {
            auto rng = Rng(seed);
            auto notes = generateMelody(p, bars, rng);
            assert(notes.length > 0);

            uint previousEnd = 0;
            foreach (nt; notes)
            {
                // la note appartient a la gamme
                immutable int semitone = (cast(int) nt.pitch - cast(int) p.rootNote) % 12;
                bool inScale = false;
                foreach (x; iv)
                    if (x == semitone)
                        inScale = true;
                assert(inScale);

                // pas de chevauchement, et tout reste dans la duree totale
                assert(nt.start >= previousEnd);
                assert(nt.length >= 1);
                assert(nt.start + nt.length <= bars * stepsPerBar);
                previousEnd = nt.start + nt.length;
            }
        }
    }
}
