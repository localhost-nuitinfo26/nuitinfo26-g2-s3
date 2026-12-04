/// PatternEngine : structures de motifs (grille de 16 pas par mesure).
module PatternEngine;

enum stepsPerBar = 16;

enum Track : size_t
{
    kick,
    snare,
    hat,
    clap,
    tom,
    ride,
    perc,
    bass
}

enum trackCount = 8;

/// Un motif de batterie d'une mesure : steps[piste][pas] = velocite (0 = silence).
struct DrumPattern
{
    ubyte[stepsPerBar][trackCount] steps;

    bool isActive(Track t, size_t step) const
    {
        return steps[t][step] > 0;
    }

    size_t hits(Track t) const
    {
        size_t n = 0;
        foreach (v; steps[t])
            if (v > 0)
                n++;
        return n;
    }
}

unittest
{
    DrumPattern d;
    assert(d.hits(Track.kick) == 0);
    d.steps[Track.kick][0] = 100;
    d.steps[Track.kick][8] = 100;
    assert(d.hits(Track.kick) == 2);
    assert(d.isActive(Track.kick, 8));
    assert(!d.isActive(Track.snare, 8));
    assert(d.steps.length == trackCount);
}