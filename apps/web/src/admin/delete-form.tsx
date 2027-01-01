"use client";

import { AlertDialog, Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";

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
  const [state, formAction, isPending] = useActionState(action, {});
  return (
    <div className="grid justify-items-start gap-3">
      <AlertDialog>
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
                <form action={formAction}>
                  <input type="hidden" name="id" value={id} />
                  <Button type="submit" variant="danger" isPending={isPending}>
                    {confirm}
                  </Button>
                </form>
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
