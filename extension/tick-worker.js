/* Timer in a worker so frame processing is not throttled while the page is hidden. */
var timer = null;
self.onmessage = function (e) {
  clearInterval(timer);
  timer = null;
  if (e.data && e.data.cmd === 'start') {
    timer = setInterval(function () { self.postMessage(1); }, e.data.ms || 40);
  }
};
