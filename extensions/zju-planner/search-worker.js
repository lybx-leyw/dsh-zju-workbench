importScripts('solver.js');
self.onmessage = ({data}) => {
  try {
    const result = PlannerSolver.solve(data, partial => self.postMessage({partial}));
    self.postMessage({result});
  } catch (e) {
    self.postMessage({error: e.message});
  }
};
