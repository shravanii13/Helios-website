"use client";

import { useTransition, type FormEvent } from "react";

/**
 * Submit a form to a useActionState action WITHOUT React's automatic form reset.
 *
 * With `<form action={…}>`, React 19 resets the form after the action. That
 * unticks the hidden native inputs behind Radix checkboxes (and clears
 * uncontrolled fields) while React state still shows them ticked, so a retry
 * after a validation error silently drops consent, "18 or over", etc.
 * Dispatching from onSubmit inside a transition keeps `pending` working and
 * leaves the form exactly as the customer left it.
 */
export function useSubmit(action: (fd: FormData) => void) {
  const [, start] = useTransition();
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(() => action(fd));
  };
}
