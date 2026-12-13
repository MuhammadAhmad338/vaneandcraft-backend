/** Resolve dashboard range presets (today, 7d, 30d, year, custom) into [from, to]. */
export function resolveDateRange(range, fromStr, toStr) {
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const startOf = (d) => {
    const c = new Date(d);
    c.setHours(0, 0, 0, 0);
    return c;
  };

  switch (range) {
    case "today":
      return { from: startOf(now), to: endOfToday };
    case "7d": {
      const from = startOf(now);
      from.setDate(from.getDate() - 6);
      return { from, to: endOfToday };
    }
    case "year":
      return { from: new Date(now.getFullYear(), 0, 1), to: endOfToday };
    case "custom": {
      const from = fromStr ? startOf(new Date(fromStr)) : startOf(now);
      const to = toStr ? new Date(toStr) : endOfToday;
      to.setHours(23, 59, 59, 999);
      if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) break;
      return { from, to };
    }
    case "30d":
    default:
      break;
  }
  const from = startOf(now);
  from.setDate(from.getDate() - 29);
  return { from, to: endOfToday };
}
