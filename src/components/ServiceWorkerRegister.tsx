"use client";

import { useEffect } from "react";

/** Registers the PWA service worker; reloads once when a new version takes over. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    const onControllerChange = () => {
      if (hadController && !reloaded) {
        reloaded = true;
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    let registration: ServiceWorkerRegistration | undefined;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        registration = reg;
        reg.update().catch(() => {});
      })
      .catch(() => {});
    // Installed PWAs (esp. iOS) resume from memory without a navigation,
    // so proactively check for a new worker when the app regains focus
    // and hourly while open. A new worker skipWaiting+claims, which fires
    // controllerchange above and reloads once into the fresh build.
    const checkForUpdate = () => registration?.update().catch(() => {});
    const onVisibility = () => {
      if (document.visibilityState === "visible") checkForUpdate();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", checkForUpdate);
    const timer = window.setInterval(checkForUpdate, 60 * 60 * 1000);
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", checkForUpdate);
      window.clearInterval(timer);
    };
  }, []);
  return null;
}
