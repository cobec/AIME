/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

const icons = { success: "check-circle", info: "information", warning: "exclamation-mark-triangle", danger: "exclamation-mark-triangle" } as const;

type AlertKind = keyof typeof icons;

export function errorMessage(error: unknown): string {
    if (error && typeof error === "object") {
        const details = "details" in error ? error.details : undefined;
        if (details && typeof details === "object" && "messages" in details && Array.isArray(details.messages)) {
            const message = details.messages[0];
            if (typeof message === "string" && message) return message;
        }
        if ("message" in error && typeof error.message === "string" && error.message) return error.message;
    }
    return String(error ?? "Unknown error");
}

// Shows a toast-style alert. Danger alerts stay open until dismissed so the message isn't missed.
export function notify(kind: AlertKind, title: string, message = "") {
    const alert = document.createElement("calcite-alert");
    alert.kind = kind;
    alert.icon = icons[kind];
    alert.label = title;
    alert.placement = "bottom";
    alert.autoClose = kind !== "danger";
    alert.autoCloseDuration = "medium";

    const titleElement = document.createElement("div");
    titleElement.slot = "title";
    titleElement.textContent = title;
    alert.append(titleElement);

    if (message) {
        const messageElement = document.createElement("div");
        messageElement.slot = "message";
        messageElement.textContent = message;
        alert.append(messageElement);
    }

    alert.addEventListener("calciteAlertClose", () => alert.remove(), { once: true });
    document.body.append(alert);
    alert.open = true;
}

export function confirmAction({ heading, message, confirmLabel = "Confirm", kind = "danger" }: {
    heading: string;
    message: string;
    confirmLabel?: string;
    kind?: AlertKind;
}) {
    return new Promise<boolean>((resolve) => {
        let confirmed = false;
        const dialog = document.createElement("calcite-dialog");
        dialog.heading = heading;
        dialog.modal = true;
        dialog.kind = kind;
        dialog.width = "s";
        dialog.textContent = message;

        const cancel = document.createElement("calcite-button");
        cancel.slot = "footer-end";
        cancel.appearance = "outline";
        cancel.kind = "neutral";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", () => { dialog.open = false; });

        const confirm = document.createElement("calcite-button");
        confirm.slot = "footer-end";
        confirm.kind = kind === "danger" ? "danger" : "brand";
        confirm.textContent = confirmLabel;
        confirm.addEventListener("click", () => {
            confirmed = true;
            dialog.open = false;
        });

        dialog.append(cancel, confirm);
        dialog.addEventListener("calciteDialogClose", () => {
            dialog.remove();
            resolve(confirmed);
        }, { once: true });
        document.body.append(dialog);
        dialog.open = true;
    });
}
