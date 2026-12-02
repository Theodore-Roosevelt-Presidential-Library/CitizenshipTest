/*
 * Citizenship Test embed — citizenshiptest.labs.trlibrary.com
 *
 * Paste where the test should appear:
 *   <div data-citizenship-test></div>
 *   <script src="https://citizenshiptest.labs.trlibrary.com/embed.js" async></script>
 *
 * Options on the div:
 *   data-view="results"   show only the state tracker
 *   data-state="ND"       preselect a state
 *   data-title="..."      accessible name for the frame
 *
 * The test loads in an iframe that grows to fit and scrolls the page to the right spot as the
 * person moves through it. When someone finishes the official test, the host page's dataLayer
 * gets a `citizenship_test_completed` event with the state, score and pass/fail.
 */
(function () {
  "use strict";
  var me = document.currentScript;
  var base = (me && me.src ? me.src : "https://citizenshiptest.labs.trlibrary.com/embed.js").replace(/embed\.js(\?.*)?$/, "");
  function mount(el) {
    if (el.getAttribute("data-citizenship-test-ready")) return;
    el.setAttribute("data-citizenship-test-ready", "1");
    var view = el.getAttribute("data-view") || "", state = el.getAttribute("data-state") || "";
    var f = document.createElement("iframe");
    f.src = base + "?embed=1" + (view ? "&view=" + encodeURIComponent(view) : "") + (state ? "&state=" + encodeURIComponent(state) : "") +
      "&host=" + encodeURIComponent(location.origin + location.pathname);
    f.title = el.getAttribute("data-title") || "Could you pass the citizenship test?";
    f.loading = "lazy";
    f.allow = "clipboard-write; web-share";
    f.style.cssText = "display:block;width:100%;border:0;height:760px;overflow:hidden;background:transparent";
    f.setAttribute("scrolling", "no");
    el.appendChild(f);
    window.addEventListener("message", function (e) {
      if (e.source !== f.contentWindow || !e.data || typeof e.data !== "object") return;
      if (e.data.type === "civicstest:height" && e.data.height > 100) f.style.height = e.data.height + "px";
      if (e.data.type === "civicstest:scroll") {
        var header = document.getElementById("top-header");
        var offset = header && getComputedStyle(header).position === "fixed" ? header.offsetHeight : 0;
        var top = f.getBoundingClientRect().top + window.pageYOffset + (e.data.top || 0) - offset - 8;
        window.scrollTo({ top: top, behavior: "smooth" });
      }
      if (e.data.type === "civicstest:completed" && window.dataLayer) {
        window.dataLayer.push({ event: "citizenship_test_completed", citizenship_test_state: e.data.state,
          citizenship_test_score: e.data.correct, citizenship_test_passed: !!e.data.passed });
      }
    });
  }
  function run() { Array.prototype.forEach.call(document.querySelectorAll("[data-citizenship-test]"), mount); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
