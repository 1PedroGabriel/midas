// Runs before every script of the app, so errors while the page loads are not lost.
// Observes only: nothing the app calls changes behavior. The inspector takes over the queue.
(() => {
  // Gone before frameworks hydrate <head>.
  document.currentScript?.remove();
  if (window.__midasEarly) return;
  const queue = [];
  const early = (window.__midasEarly = {
    queue,
    add: (...entry) => queue.length < 50 && queue.push(entry),
  });
  window.addEventListener("error", (e) => early.add("error", e), true);
  window.addEventListener("unhandledrejection", (e) =>
    early.add("rejection", e.reason),
  );
  const original = console.error;
  console.error = function (...args) {
    try {
      early.add("console", args);
    } catch {}
    return original.apply(this, args);
  };
})();
