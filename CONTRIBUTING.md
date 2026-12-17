# Contributing to GateVoice

Thank you for helping. GateVoice is used at real airport counters, so the most important contribution is **checking the translations.**

## 🙏 Native speakers: please review a language

Every ready-made phrase in [`src/data/seed-phrases.json`](src/data/seed-phrases.json) was translated without a native speaker. Each translation has a status:

```json
"review": { "ps": "draft: needs native-speaker check", ... }
```

We especially need **Dari** and **Pashto** speakers, then Korean, Chinese, Russian, Italian and German.

### What to check

For each phrase, read the English (`en`) and your language (`t.<code>`), then ask yourself:

1. **Is it right?** Same facts, nothing added, nothing missing.
2. **Is it natural?** Would ground staff in your country really say it this way?
3. **Is the tone right?** Bad news (bags left behind, delays, extra charges) must sound sincerely sorry, not cheerful. Polite but simple, for a tired traveller.
4. **Is it easy to hear?** Short sentences that make sense when read aloud by a phone voice.
5. **Are the blanks intact?** Words in curly brackets like `{flight}`, `{bags}`, `{time}` must stay exactly as they are (not translated) and sit in a natural place. For Dari and Pashto, check that the sentence still reads correctly right-to-left with a number or flight code like `Q2 401` in the blank.
6. **Yes / No buttons:** check `yes` and `no` for your language in [`shared/languages.json`](shared/languages.json).

### How to send your review

**Easiest (no code):** open an [issue](../../issues/new) titled `Review: <language>`. For each phrase, write OK, or paste your corrected sentence.

**On GitHub:**

1. Edit `src/data/seed-phrases.json` in the browser (the pencil icon).
2. Fix the text in `t.<code>`.
3. Change that phrase's `review.<code>` to `"checked by <your name or handle>, <YYYY-MM-DD>"`.
4. Open a pull request. Mention your connection to the language (native speaker, interpreter, …).

Then run `npm test`. One test imports every seed phrase through the same checks the app uses, so a broken `{blank}` is caught.

### Suggesting new phrases

Open an issue with the English phrase, the section (Check-in, Baggage, Gate, Help) and why counter staff need it. Phrases that are common at small airports and seaplane terminals are most useful.

## Adding a language

See [README → Add a language](README.md#add-a-language). New languages need at least one native-speaker reviewer before release.

## Code contributions

```bash
npm install && npm --prefix worker install
npm test
npm run typecheck
```

- Keep it **offline first**: anything saved must work with no signal.
- Keep **touch targets at least 44 px** and text large. It's used one-handed at a busy counter.
- Test **right-to-left** (switch to Dari or Pashto) for any UI change.
- Translation rules live in one place: [`worker/src/prompts.ts`](worker/src/prompts.ts). If you change them, explain why in the pull request, with before/after examples.
- Don't add tracking, analytics or accounts.
- Add tests for logic in `src/lib/`.

## Code of conduct

Be kind and patient. Many contributors are airport staff and translators, not programmers. Every question is welcome.
