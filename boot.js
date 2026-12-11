/* Farsi pages start right-to-left before the first paint (no flash of a mirrored layout) */
try { if (localStorage.getItem("cal.persian") === "1") { document.documentElement.lang = "fa"; document.documentElement.dir = "rtl"; } } catch (e) {}
