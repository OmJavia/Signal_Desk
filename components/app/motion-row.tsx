"use client";

import { motion } from "motion/react";
import { duration, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Table row animation (spec §12): new rows fade and rise 6px, staggered 20ms (max 10 rows);
 * re-sorting moves rows with layout="position". Hover is a background change only.
 */
export function MotionRow({ index, className, children, ...rest }: React.ComponentProps<typeof motion.tr> & { index: number }) {
  return (
    <motion.tr
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: duration.base, ease, delay: Math.min(index, 10) * 0.02 }}
      data-slot="table-row"
      className={cn("border-b transition-colors hover:bg-muted/50", className)}
      {...rest}
    >
      {children}
    </motion.tr>
  );
}
