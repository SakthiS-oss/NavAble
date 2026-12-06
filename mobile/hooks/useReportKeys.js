import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import { STORAGE_KEYS } from "../constants";

// The private delete keys for reports made on this phone, by report id. The backend gives
// a key only to the reporter, so only reports made here can be deleted from here.
export default function useReportKeys() {
  const [keys, setKeys] = useState({});

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEYS.reportKeys)
      .then((saved) => {
        const parsed = saved ? JSON.parse(saved) : {};
        if (parsed && typeof parsed === "object") setKeys(parsed);
      })
      .catch(() => {});
  }, []);

  function save(next) {
    setKeys(next);
    AsyncStorage.setItem(STORAGE_KEYS.reportKeys, JSON.stringify(next)).catch(() => {});
  }

  return {
    keyFor: (id) => keys[id],
    remember: (id, key) => save({ ...keys, [id]: key }),
    forget: (id) => {
      const { [id]: _removed, ...rest } = keys;
      save(rest);
    },
  };
}
