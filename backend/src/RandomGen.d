struct Rng
{
    private ulong state;

    this(ulong seed)
    {
        state = seed == 0 ? 0x9E3779B97F4A7C15UL : seed;
        foreach (_; 0 .. 4)
            next(); // chauffe le generateur
    }

    ulong next()
    {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        return state;
    }

    /// Entier dans [0, n)
    uint below(uint n)
    {
        return n == 0 ? 0 : cast(uint)(next() % n);
    }

    /// Reel dans [0, 1)
    double unit()
    {
        return (next() >> 11) * (1.0 / 9007199254740992.0);
    }

    /// Vrai avec la probabilite p
    bool chance(double p)
    {
        return unit() < p;
    }
}

unittest
{
    auto a = Rng(123);
    auto b = Rng(123);
    foreach (_; 0 .. 100)
        assert(a.next() == b.next());

    auto r = Rng(7);
    foreach (_; 0 .. 1000)
    {
        assert(r.below(5) < 5);
        immutable u = r.unit();
        assert(u >= 0.0 && u < 1.0);
    }
}
