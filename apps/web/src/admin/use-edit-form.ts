"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, startTransition, useActionState } from "react";

import type { ActionState } from "./action.ts";

const NOT_SENT = {};

/**
 * Runs a server action with the entries of a form. Unlike with `<form action>`, the form keeps
 * them afterwards, so that people can correct what was refused.
 */
export function useEditForm<Result>(
  action: (previous: ActionState<Result>, form: FormData) => Promise<ActionState<Result>>,
) {
  const t = useTranslations("admin");
  const [state, dispatch, isPending] = useActionState<ActionState<Result>, FormData>(
    action,
    NOT_SENT,
  );
  const send = (form: HTMLFormElement) => {
    const entries = new FormData(form);
    startTransition(() => dispatch(entries));
  };
  return {
    state,
    isPending,
    /** The last attempt worked. */
    isDone: !isPending && state !== NOT_SENT && state.error === undefined,
    send,
    error: state.error && t(`actionErrors.${state.error}`),
    formProps: {
      onSubmit: (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        send(event.currentTarget);
      },
      validationErrors: Object.fromEntries(
        (state.fields ?? []).map((field) => [field, t("forms.invalidField")]),
      ),
    },
  };
}
