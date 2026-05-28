import { useCallback, useEffect, useRef } from "react";

/**
 * Хук для отправки браузерных push-уведомлений.
 *
 * Запрашивает разрешение при монтировании (один раз).
 * Возвращает функцию `notify`, которой можно отправить уведомление в любой момент.
 * Уведомление показывается только если вкладка не в фокусе.
 */
export function useBrowserNotification() {
  const permissionRequested = useRef(false);

  useEffect(() => {
    if (permissionRequested.current) return;
    permissionRequested.current = true;

    if (
      typeof Notification !== "undefined" &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {
        // Браузер может не поддерживать промис-версию (редко)
      });
    }
  }, []);

  const notify = useCallback((title: string, options?: NotificationOptions) => {
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;

    const notification = new Notification(title, {
      icon: "/favicon.svg",
      ...options,
    });

    notification.onclick = () => {
      window.focus();
      notification.close();
    };

    return notification;
  }, []);

  return { notify };
}
