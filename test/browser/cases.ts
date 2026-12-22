/** Text changes that are easy to get wrong. Each list is stepped through in order. */
export const CASES: [label: string, values: string[]][] = [
  // words
  ["one letter", ["x", "y"]],
  ["one letter in a word", ["bold", "bolt"]],
  ["everything", ["north", "East", "up"]],
  ["a word added and removed", ["Save", "Save draft", "Save"]],
  ["a word in front", ["Reply", "Quick Reply"]],
  ["words swapped", ["left right", "right left"]],
  ["a word repeated", ["one by one", "two by two", "one by one"]],
  ["capitals", ["Sign In", "sign in"]],
  ["punctuation", ["Ready?", "Ready", "Ready…"]],
  ["kerned pairs", ["AVATAR", "AWAY", "Total", "Toll"]],
  ["ligatures", ["office 1", "office 2", "afflict"]],
  ["a long word", ["internationalization", "internationally"]],
  ["a long sentence", ["We packed your parcel this morning at the depot", "We posted your parcel this evening from the shop"]],
  // numbers
  ["more and fewer digits", ["$86", "$9,417,250", "$3"]],
  ["same length", ["£4,096", "£7,513"]],
  ["down to the sign", ["$7", "$", "$7", "$615"]],
  ["a digit in the middle", ["482,913", "4,827,913"]],
  ["brackets and percent", ["(2,480)", "(6,135)", "38%", "61%"]],
  ["no-break space", ["2,730.45\u00a0€", "2,768.90\u00a0€", "612.08\u00a0€"]],
  ["negative", ["12", "-12", "−3"]],
  ["in a sentence", ["4 new messages", "14 new messages", "8 new messages"]],
  ["two in a sentence", ["Step 1 of 12", "Step 1 of 16", "Step 5 of 16"]],
  ["number to word", ["2 left", "two left"]],
  ["versions", ["v3.0.9", "v3.1.0", "v4.0.0"]],
  ["dates and times", ["2031-05-09", "2031-06-09", "9:59", "10:00"]],
  // lines
  ["line added above", ["2,048", "Sum\n2,048", "2,048"]],
  ["line added and number changed", ["2,048", "Sum\n7,391"]],
  ["middle line", ["top\n350\nend", "top\n978\nend"]],
  ["lines swapped", ["label\n640", "640\nlabel"]],
  ["last line", ["first\nsecond", "first\nthird one"]],
  ["lines come and go", ["red\ngreen", "red\ngreen\nblue", "green\nblue"]],
  ["every line edited", ["A small grey cat\nsleeps on the warm step", "A large grey dog\nsits by the cold door"]],
  ["lines joined", ["good\nmorning", "good morning"]],
  ["empty line", ["above\n\nbelow", "above\nbelow"]],
  ["long lines", ["Thank you for your order, it is being prepared now\nand we will write again as soon as it leaves us", "Thank you for waiting, your order has left us now\nand you can follow it on the map until it arrives"]],
  // nothing, and spaces
  ["empty", ["", "some text", ""]],
  ["empty and lines", ["up\ndown", "", "in\nout"]],
  ["double space", ["wide gap", "wide  gap", "wide gap"]],
  // scripts
  ["emoji", ["Hi 🌻", "So long 🌻", "👩‍🚀 2", "👩‍🚀 3"]],
  ["emoji on two lines", ["👋 1\nab", "👋 2\nab"]],
  ["accents", ["résumé", "resume"]],
  ["Hebrew", ["בוקר טוב", "ערב טוב", "בוקר אור"]],
  ["Hebrew with a number", ["יש 3 פריטים", "יש 12 פריטים"]],
  ["Arabic", ["مرحبا", "مرحبتين"]],
  ["Arabic words", ["صباح الخير", "صباح النور"]],
  ["Arabic with a number", ["مرحبا ١", "مرحبا ٢"]],
  ["Arabic lam-alef", ["سلام", "كلام", "سلامة"]],
];

/** The ones to repeat in a right-to-left container. */
export const RTL = CASES.filter(([label]) => /^(Hebrew|Arabic)/.test(label));
