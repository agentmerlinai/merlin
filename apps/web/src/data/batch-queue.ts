/* Queue math for the batch estimator: Erlang C (M/M/c) wait, the
   Allen-Cunneen general-service correction (service/arrival variation), and
   Little's law helpers. All values are in seconds except where noted.

   Model: each slot visit is a service with mean duration serviceMean; the
   offered load is total arrival rate x mean service per job, in slots. The
   nonzero wait applies per visit, so a frozen job that suspends and resumes
   waits per visit including its resume segment. */

/* Probability a newly arrived visit queues (Erlang C), given offered load in
   slots. Requires load < slots; returns 1 as load approaches slots. */
export const erlangC = (slots: number, load: number): number => {
  const rho = load / slots;
  let sum = 0;
  let term = 1; // (c*rho)^0/0!
  for (let k = 0; k < slots; k++) {
    sum += term;
    term *= (slots * rho) / (k + 1);
  }
  // term is now (c*rho)^c/c!; C = term / (term + (1-rho)*sum).
  return term / (term + (1 - rho) * sum);
};

/* Mean queue wait per visit (seconds). Null when the queue is unstable
   (load >= slots) or no service is offered. arrivalVariation/serviceVariation
   are squared-coefficient-of-variation inputs (1 = Poisson/exponential). */
export const meanWaitPerVisit = (
  slots: number,
  load: number,
  serviceMean: number,
  arrivalVariation = 1,
  serviceVariation = 1,
): number | null => {
  if (load >= slots || slots <= 0 || serviceMean <= 0) return null;
  const mmc = erlangC(slots, load) * serviceMean / (slots - load);
  const factor = (arrivalVariation * arrivalVariation + serviceVariation * serviceVariation) / 2;
  return mmc * factor;
};

/* Little's law: mean number in a state = arrival rate x mean time in it. */
export const little = (ratePerSecond: number, seconds: number): number => ratePerSecond * seconds;
