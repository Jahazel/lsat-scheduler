const offset = Number(process.env.VERIFY_CLOCK_OFFSET_MS ?? 0);
if (!Number.isFinite(offset)) throw new Error("VERIFY_CLOCK_OFFSET_MS must be a number of milliseconds.");

if (offset !== 0) {
  const RealDate = Date;
  const now = () => RealDate.now() + offset;
  function ShiftedDate(...args) {
    if (!new.target) return new RealDate(now()).toString();
    return args.length === 0 ? new RealDate(now()) : new RealDate(...args);
  }
  for (const key of ["parse", "UTC"]) ShiftedDate[key] = RealDate[key];
  ShiftedDate.prototype = RealDate.prototype;
  ShiftedDate.now = now;
  globalThis.Date = ShiftedDate;
}
