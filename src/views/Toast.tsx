import { motion } from 'motion/react';
import { useEffect } from 'react';
import { notice } from '../app/signal.ts';
export function Toast() {
  const message = notice.useValue();
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(
      () => {
        if (notice.read() === message) notice.publish(null);
      },
      message.undo ? 7500 : 3400,
    );
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <motion.div
      initial={false}
      animate={{ opacity: message ? 1 : 0 }}
      transition={{ duration: 0.12 }}
      id="toast"
      role="status"
      style={{ display: message ? 'flex' : 'none' }}
    >
      {message?.text}
      {message?.undo && (
        <button
          onClick={() => {
            notice.publish(null);
            message.undo?.();
          }}
        >
          Urungkan
        </button>
      )}
    </motion.div>
  );
}
