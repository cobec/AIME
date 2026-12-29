export function getElement<Tag extends keyof HTMLElementTagNameMap>(
    id: string, tag: Tag
): HTMLElementTagNameMap[Tag] {
    const element = document.querySelector<HTMLElementTagNameMap[Tag]>(`${tag}#${CSS.escape(id)}`);
    if (!element) {
        throw new Error(`Missing <${tag}> element #${id}.`);
    }
    return element;
}
