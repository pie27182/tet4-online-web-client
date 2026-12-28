// A worker that keeps time while it is told to: a page behind others gets no more pictures, and its
// game goes on.
let timer;
onmessage = ({ data: on }) => {
    clearInterval(timer);
    if (on) timer = setInterval(postMessage, 8, null);
};
