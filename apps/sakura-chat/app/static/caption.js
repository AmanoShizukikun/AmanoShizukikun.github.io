(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.NSLMCaptions = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const RANK = { ambient: 1, reply: 2, user: 3 };

  function create({ onChange = () => {}, now = () => Date.now(), minHold = 1200, ambientQuiet = 4000, ambientBase = 2600, ambientPerChar = 90 } = {}) {
    const want = { user: null, reply: null, ambient: null };
    let shown = null;
    let shownAt = -Infinity;
    let busy = false, quietUntil = -Infinity;

    const same = (a, b) => (!a && !b) || (a && b && a.owner === b.owner && a.text === b.text && a.who === b.who);
    function show(next) {
      if (same(shown, next)) return;
      if (!shown || !next || shown.owner !== next.owner) shownAt = now();
      shown = next;
      onChange(shown ? { ...shown } : null);
    }
    function settle() {
      const t = now();
      if (want.ambient && (t >= want.ambient.until || busy || t < quietUntil)) want.ambient = null;
      const owner = ["user", "reply", "ambient"].find((o) => want[o]);
      const next = owner ? { owner, text: want[owner].text, who: want[owner].who } : null;
      if (shown && (!next || RANK[next.owner] < RANK[shown.owner]) && t - shownAt < minHold) return;
      show(next);
    }

    return {
      set(owner, text, who = "") {
        if (!(owner in want)) throw new Error("字幕的擁有者只有 user、reply、ambient");
        text = String(text || "");
        if (!text) { want[owner] = null; settle(); return true; }
        if (owner === "ambient") {
          const t = now();
          if (busy || t < quietUntil || want.user || want.reply) return false;
          want.ambient = { text, who, until: t + ambientBase + text.length * ambientPerChar };
        } else want[owner] = { text, who };
        settle();
        return true;
      },
      clear(owner) { if (owner in want) { want[owner] = null; settle(); } },
      busy(on) {
        on = !!on;
        if (busy && !on) quietUntil = now() + ambientQuiet;
        busy = on;
        if (on) want.ambient = null;
        settle();
      },
      tick: settle,
      reset() { want.user = want.reply = want.ambient = null; busy = false; quietUntil = -Infinity; shownAt = -Infinity; show(null); },
      get current() { return shown ? { ...shown } : null; },
    };
  }

  return { create, RANK };
});
