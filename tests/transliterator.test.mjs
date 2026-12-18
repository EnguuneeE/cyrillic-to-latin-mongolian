import test from "node:test";
import assert from "node:assert/strict";
import {
  latinToCyrillic,
  latinToCyrillicTokens,
  cyrillicToLatin,
} from "../src/transliterator.js";
import { parseGoogleDocId } from "../src/googleDocs.js";

test("converts common Mongolian greetings and sentences accurately", () => {
  assert.equal(latinToCyrillic("Sain baina uu?"), "Сайн байна уу?");
  assert.equal(
    latinToCyrillic("Bi mongol hun, Ulaanbaatart amidardag."),
    "Би монгол хүн, Улаанбаатарт амьдардаг."
  );
  assert.equal(
    latinToCyrillic("Onoodor odor saihan baina shuu!"),
    "Өнөөдөр өдөр сайхан байна шүү!"
  );
  assert.equal(
    latinToCyrillic("Bayarlalaa, amjilt husye!"),
    "Баярлалаа, амжилт хүсье!"
  );
});

test("handles context-aware particle harmony (uu / ruu / luu)", () => {
  assert.equal(latinToCyrillic("Sain baina uu?"), "Сайн байна уу?");
  assert.equal(latinToCyrillic("Tiim uu?"), "Тийм үү?");
  assert.equal(latinToCyrillic("Zov uu?"), "Зөв үү?");
  assert.equal(latinToCyrillic("Bi hot ruu yavna"), "Би хот руу явна");
  assert.equal(latinToCyrillic("Bi ger luu yavna"), "Би гэр лүү явна");
});

test("handles -gui suffix without corrupting back-vowel stems", () => {
  assert.equal(latinToCyrillic("bolohgui"), "болохгүй");
  assert.equal(latinToCyrillic("yavahgui"), "явахгүй");
  assert.equal(latinToCyrillic("medehgui"), "мэдэхгүй");
  assert.equal(latinToCyrillic("hoolgui"), "хоолгүй");
  assert.equal(latinToCyrillic("mongogui"), "мөнгөгүй");
});

test("supports spelling aliases (kh/x -> х, w -> в, c -> ц)", () => {
  assert.equal(latinToCyrillic("khun"), "хүн");
  assert.equal(latinToCyrillic("xun"), "хүн");
  assert.equal(latinToCyrillic("saikhan"), "сайхан");
  assert.equal(latinToCyrillic("yawah"), "явах");
  assert.equal(latinToCyrillic("cag"), "цаг");
});

test("supports explicit modifiers (o', u', ö, ü, ')", () => {
  assert.equal(latinToCyrillic("o'do'r"), "өдөр");
  assert.equal(latinToCyrillic("u's"), "үс");
  assert.equal(latinToCyrillic("mor'"), "морь");
});

test("supports optional chat shorthand toggle", () => {
  assert.equal(
    latinToCyrillic("Sn bnu, ymar bna daa?", { shorthand: true }),
    "Сайн байна уу, ямар байна даа?"
  );
  assert.equal(
    latinToCyrillic("mdhgui", { shorthand: true }),
    "мэдэхгүй"
  );
  assert.equal(
    latinToCyrillic("sn", { shorthand: false }),
    "сн"
  );
});

test("provides clickable alternatives for ambiguous words", () => {
  const tokens = latinToCyrillicTokens("us duu hun");
  const words = tokens.filter((t) => t.type === "word");
  assert.deepEqual(words[0].alternatives, ["ус", "үс"]);
  assert.deepEqual(words[1].alternatives, ["дүү", "дуу"]);
  assert.deepEqual(words[2].alternatives, ["хүн", "хун"]);
});

test("preserves casing, URLs, emails, and punctuation", () => {
  assert.equal(latinToCyrillic("MONGOL"), "МОНГОЛ");
  assert.equal(
    latinToCyrillic("Site: https://example.com/test, email: test@mail.mn!"),
    "Ситэ: https://example.com/test, эмайл: test@mail.mn!"
  );
});

test("supports reverse Cyrillic -> Latin transliteration", () => {
  assert.equal(cyrillicToLatin("Сайн байна уу?"), "Sain baina uu?");
  assert.equal(cyrillicToLatin("Би монгол хүн"), "Bi mongol khün");
  assert.equal(
    cyrillicToLatin("Би монгол хүн", { plainAscii: true }),
    "Bi mongol hun"
  );
});

test("auto-fixes common Mongolian typos and keeps literal fallback", () => {
  assert.equal(latinToCyrillic("bayarlaa"), "баярлалаа");
  assert.equal(latinToCyrillic("Bayarlaa, medku bna shdee!"), "Баярлалаа, мэдэхгүй байна шүү дээ!");
  assert.equal(latinToCyrillic("uuchlara, onoodr margash"), "уучлаарай, өнөөдөр маргааш");
  assert.equal(latinToCyrillic("sainuu bolku bgaa"), "сайн уу болохгүй байгаа");

  // Keeps literal fallback as clickable alternative
  const tokens = latinToCyrillicTokens("bayarlaa");
  assert.equal(tokens[0].autoFixed, true);
  assert.deepEqual(tokens[0].alternatives, ["баярлалаа", "баярлаа"]);

  // Respects fixTypos: false
  assert.equal(latinToCyrillic("bayarlaa", { fixTypos: false }), "баярлаа");
});

test("auto-fixes chat 'v' used as 'ү', stretched letters, and 1-edit typos", () => {
  assert.equal(latinToCyrillic("hvvhed"), "хүүхэд");
  assert.equal(latinToCyrillic("medehgvi"), "мэдэхгүй");
  assert.equal(latinToCyrillic("shvv"), "шүү");
  assert.equal(latinToCyrillic("bayarlalaaaa"), "баярлалаа");
  assert.equal(latinToCyrillic("monglo"), "монгол");
  assert.equal(latinToCyrillic("amjlit"), "амжилт");
  assert.equal(latinToCyrillic("ulaanbaatr"), "улаанбаатар");
  // Real 'в' words stay intact
  assert.equal(latinToCyrillic("yavah avah davaa"), "явах авах даваа");
});

test("parses Google Doc URLs and raw document IDs", () => {
  assert.equal(
    parseGoogleDocId("https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/edit?usp=sharing"),
    "1AbCdEfGhIjKlMnOpQrStUvWxYz_12345"
  );
  assert.equal(
    parseGoogleDocId("1AbCdEfGhIjKlMnOpQrStUvWxYz_12345"),
    "1AbCdEfGhIjKlMnOpQrStUvWxYz_12345"
  );
  assert.equal(parseGoogleDocId("not-a-doc"), null);
});
