"use client";

import { AlertDialog, Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import { startTransition, useActionState, useState } from "react";

import type { ActionState } from "./action.ts";

interface DeleteFormProps {
  action: (previous: ActionState, form: FormData) => Promise<ActionState>;
  id: string;
  /** Says what would be deleted, above the question. */
  name: string;
  submit: string;
  description: string;
  confirm: string;
}

/** A button that deletes something after a second question. */
export function DeleteForm({ action, id, name, submit, description, confirm }: DeleteFormProps) {
  const t = useTranslations("admin");
  const [state, dispatch, isPending] = useActionState(action, {});
  const [isOpen, setOpen] = useState(false);

  // The question closes at once, because a refusal is explained on the page below it.
  const send = () => {
    const form = new FormData();
    form.set("id", id);
    setOpen(false);
    startTransition(() => dispatch(form));
  };
  return (
    <div className="grid justify-items-start gap-3">
      <AlertDialog isOpen={isOpen} onOpenChange={setOpen}>
        <Button variant="danger" isPending={isPending}>
          {submit}
        </Button>
        <AlertDialog.Backdrop>
          <AlertDialog.Container>
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Heading>{name}</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>{description}</AlertDialog.Body>
              <AlertDialog.Footer>
                <Button slot="close" variant="secondary">
                  {t("forms.cancel")}
                </Button>
                <Button variant="danger" onPress={send}>
                  {confirm}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
      {state.error && (
        <p role="alert" className="text-danger">
          {t(`actionErrors.${state.error}`)}
        </p>
      )}
    </div>
  );
}
