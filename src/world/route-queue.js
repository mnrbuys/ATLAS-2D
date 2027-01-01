export function routeQueue() {
  const heap = [];
  function push(id, score) {
    let i = heap.length;
    heap.push(null);
    while (i && heap[(i - 1) >> 1][1] > score) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = [id, score];
  }
  function pop() {
    const first = heap[0], last = heap.pop();
    if (!heap.length) return first;
    let i = 0;
    while (i * 2 + 1 < heap.length) {
      let child = i * 2 + 1;
      if (child + 1 < heap.length && heap[child + 1][1] < heap[child][1]) child++;
      if (heap[child][1] >= last[1]) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
    return first;
  }
  return {push, pop, heap};
}
