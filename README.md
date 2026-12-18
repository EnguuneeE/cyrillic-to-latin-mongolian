# Монгол Галиг — Mongolian Latin to Cyrillic Web App

A fast, lightweight web application that converts Mongolian words written in English (Latin / Galig) letters into Mongolian Cyrillic — and back.

## Features

- **Smart Mongolian Transliteration**: Recognizes digraphs (`sh → ш`, `ch → ч`, `ts → ц`, `kh/h/x → х`, `ya → я`, `yo → ё`, `yu → ю`, `ye → е`), vowel harmony (`ө`/`ү` vs `о`/`у`), and `-гүй` suffix rules.
- **Context-Aware Particles**: Automatically harmonizes `uu → уу/үү`, `ruu → руу/рүү`, and `luu → луу/лүү` based on the previous word.
- **One-Click Variant Picker**: Click any dotted-underlined ambiguous word (e.g., `ус`/`үс`, `хүн`/`хун`, `дүү`/`дуу`) to switch variants instantly.
- **Chat Shorthand Mode**: Optional expansion for everyday Mongolian chat abbreviations (`sn bnu → сайн байна уу`, `mdhgui → мэдэхгүй`, `tgd → тэгээд`).
- **Bidirectional**: Flip between **Latin → Cyrillic** and **Cyrillic → Latin** with one click.
- **Offline Ready & Themeable**: Light/dark theme, special-character quick keys (`o'`, `u'`, `'`, `"`), recent conversion history, and responsive mobile design.

## Run Locally

Start a local static server from the project folder:

```bash
npm run dev
```

Then open `http://localhost:3000` in your browser.

## Run Tests

```bash
npm test
```

## Deployment

This is a static web app with zero build step — it deploys directly on **GitHub Pages**, **Vercel**, or **Netlify**.
