import std.algorithm.comparison : clamp;

enum Emotion
{
    joy,
    sadness,
    energy,
    calm,
    mystery,
    tension
}

enum Scale
{
    major,
    minor,
    dorian,
    phrygian,
    pentatonicMinor
}

struct MusicParams
{
    uint bpm = 100;
    Scale scale = Scale.major;
    ubyte rootNote = 60; /// note MIDI de la tonique (60 = Do central)
    double density = 0.5; /// 0..1 : quantite de notes / de hi-hats
    double syncopation = 0.2; /// 0..1 : probabilite de coups hors temps
    double swing = 0.0; /// 0..0.5 : applique au moment de la lecture
    bool fourOnFloor = false; /// grosse caisse sur chaque temps
}

private uint lerpBpm(uint lo, uint hi, double t)
{
    return cast(uint)(lo + (hi - lo) * t);
}

MusicParams mapEmotion(Emotion e, double intensity = 0.5)
{
    immutable double t = clamp(intensity, 0.0, 1.0);
    MusicParams p;

    final switch (e)
    {
    case Emotion.joy:
        p.bpm = lerpBpm(105, 135, t);
        p.scale = Scale.major;
        p.rootNote = 60;
        p.density = 0.55 + 0.30 * t;
        p.syncopation = 0.25;
        p.swing = 0.10;
        p.fourOnFloor = t > 0.5;
        break;

    case Emotion.sadness:
        p.bpm = lerpBpm(60, 80, t);
        p.scale = Scale.minor;
        p.rootNote = 57;
        p.density = 0.20 + 0.25 * t;
        p.syncopation = 0.10;
        p.swing = 0.0;
        p.fourOnFloor = false;
        break;

    case Emotion.energy:
        p.bpm = lerpBpm(130, 170, t);
        p.scale = Scale.pentatonicMinor;
        p.rootNote = 62;
        p.density = 0.70 + 0.30 * t;
        p.syncopation = 0.30;
        p.swing = 0.0;
        p.fourOnFloor = true;
        break;

    case Emotion.calm:
        p.bpm = lerpBpm(65, 85, t);
        p.scale = Scale.dorian;
        p.rootNote = 60;
        p.density = 0.15 + 0.20 * t;
        p.syncopation = 0.05;
        p.swing = 0.05;
        p.fourOnFloor = false;
        break;

    case Emotion.mystery:
        p.bpm = lerpBpm(85, 110, t);
        p.scale = Scale.phrygian;
        p.rootNote = 59;
        p.density = 0.30 + 0.30 * t;
        p.syncopation = 0.35;
        p.swing = 0.0;
        p.fourOnFloor = false;
        break;

    case Emotion.tension:
        p.bpm = lerpBpm(100, 130, t);
        p.scale = Scale.phrygian;
        p.rootNote = 58;
        p.density = 0.50 + 0.40 * t;
        p.syncopation = 0.40;
        p.swing = 0.0;
        p.fourOnFloor = t > 0.4;
        break;
    }
    return p;
}

unittest
{
    // Le tempo suit l'emotion
    assert(mapEmotion(Emotion.sadness).bpm < mapEmotion(Emotion.energy).bpm);
    assert(mapEmotion(Emotion.calm).density < mapEmotion(Emotion.energy).density);

    // L'intensite augmente le tempo
    assert(mapEmotion(Emotion.joy, 1.0).bpm > mapEmotion(Emotion.joy, 0.0).bpm);

    // Gammes attendues
    assert(mapEmotion(Emotion.joy).scale == Scale.major);
    assert(mapEmotion(Emotion.sadness).scale == Scale.minor);

    // Une intensite hors bornes est ramenee dans [0, 1]
    assert(mapEmotion(Emotion.joy, 5.0).bpm == mapEmotion(Emotion.joy, 1.0).bpm);
}
