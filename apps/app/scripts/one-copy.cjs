/**
 * expo-router 的每一個檔（一百多個）都自己帶著一樣的「把舊式模組包成新式」小函式，第一包因此多了好幾 KB。
 * 網頁版打包時把它們拿掉，改成從 web-lite/interop.js 拿同一份。
 */
const path = require("node:path");

const SHARED = path.join(__dirname, "web-lite/interop.js");
/** 檔案裡的名字 → 共用那一份裡叫什麼；null＝只有它自己人用，拿掉就好。 */
const NAMES = { _interop_require_default: "one", _interop_require_wildcard: "all", _getRequireWildcardCache: null };
const WHERE = /node_modules[\\/]expo-router[\\/]build[\\/]/;

const oneCopy = ({ types: t }, { web }) => ({
  name: "one-copy",
  visitor: {
    Program(program, { filename = "" }) {
      if (!web || !WHERE.test(filename)) return;
      const own = program.get("body").filter((p) => p.isFunctionDeclaration() && p.node.id.name in NAMES);
      const used = own.map((p) => p.node.id.name).filter((n) => NAMES[n]);
      own.forEach((p) => p.remove());
      if (!used.length) return;
      const from = t.callExpression(t.identifier("require"), [t.stringLiteral(SHARED)]);
      const names = t.objectPattern(used.map((n) => t.objectProperty(t.identifier(NAMES[n]), t.identifier(n))));
      program.unshiftContainer("body", t.variableDeclaration("var", [t.variableDeclarator(names, from)]));
    },
  },
});
module.exports = { oneCopy, SHARED };
