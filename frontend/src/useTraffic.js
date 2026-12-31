// Real visitor numbers from the server (the same count as Admin → Visitors).
import { useEffect, useState } from "react";
import { api } from "./shopApi";

const REFRESH_MS = 60 * 1000;

export function useTraffic() {
  const [traffic, setTraffic] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.hidden) return;
      api("/store/traffic")
        .then((data) => alive && setTraffic(data))
        .catch(() => {}); // the numbers are a nice extra: without them nothing is shown
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return traffic;
}
