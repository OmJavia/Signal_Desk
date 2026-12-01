"use client";

import { motion } from "motion/react";
import { fadeRise } from "@/lib/motion";

/** Route change: content fades in with a 4px rise (180ms). No exit animation. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <motion.div {...fadeRise(4)}>{children}</motion.div>;
}
