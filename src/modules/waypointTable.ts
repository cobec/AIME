/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

// x/y are in Web Mercator meters; z is in meters.
export interface Waypoint {
    x: number;
    y: number;
    z: number;
    ref: string;
    ready?: Promise<unknown>;
}

export const FEET_PER_METER = 3.281;
const ORIGIN_SHIFT = 20037508.342789244;
const MAX_MERCATOR_LATITUDE = 85.05112878;

export function toLngLat(x: number, y: number): [number, number] {
    return [
        x / ORIGIN_SHIFT * 180,
        Math.atan(Math.exp(y / ORIGIN_SHIFT * Math.PI)) * 360 / Math.PI - 90
    ];
}

export function toXY(longitude: number, latitude: number): [number, number] {
    return [
        longitude * ORIGIN_SHIFT / 180,
        Math.log(Math.tan((90 + latitude) * Math.PI / 360)) * ORIGIN_SHIFT / Math.PI
    ];
}

const fields = {
    lon: { min: -180, max: 180, message: "Longitude must be between -180 and 180." },
    lat: { min: -MAX_MERCATOR_LATITUDE, max: MAX_MERCATOR_LATITUDE, message: "Latitude must be between -85.05 and 85.05." },
    alt: { min: 0, max: Infinity, message: "Altitude must be a number of feet, 0 or greater." }
};

const rowActions = [
    { op: "insert", text: "Insert waypoint after", icon: "plus" },
    { op: "up", text: "Move up", icon: "chevron-up" },
    { op: "down", text: "Move down", icon: "chevron-down" },
    { op: "delete", text: "Delete waypoint", icon: "trash" }
] as const;

export class WaypointTable {
    private table: HTMLTableElement;
    private onChange: (change: "values" | "structure") => void;
    private emptyText: string;
    private points: Waypoint[] = [];
    private editable = false;
    private deferredRender = false;

    constructor(table: HTMLTableElement, { onChange, emptyText = "No waypoints" }: {
        onChange: WaypointTable["onChange"];
        emptyText?: string;
    }) {
        this.table = table;
        this.onChange = onChange;
        this.emptyText = emptyText;

        table.addEventListener("input", (event) => this.handleInput(event));
        table.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && event.target instanceof HTMLElement && event.target.closest("td[data-field]")) {
                event.preventDefault();
                event.target.blur();
            }
        });
        table.addEventListener("focusout", (event) => {
            if (this.deferredRender && !(event.relatedTarget instanceof Node && table.contains(event.relatedTarget))) {
                this.render();
            }
        });
        table.addEventListener("click", (event) => {
            const item = event.target instanceof Element
                && event.target.closest<HTMLElementTagNameMap["calcite-dropdown-item"]>("calcite-dropdown-item[data-op]");
            if (item && !item.disabled && item.dataset.op) {
                this.applyRowAction(Number(item.closest("tr")?.dataset.index), item.dataset.op);
            }
        });
    }

    setPoints(points: Waypoint[], { editable = false, emptyText = this.emptyText } = {}) {
        this.points = points;
        this.editable = editable;
        this.emptyText = emptyText;
        this.render({ force: true });
    }

    get invalidCount() {
        return this.table.querySelectorAll("td.invalid").length;
    }

    // Avoid replacing cells while the user is typing in one; render once focus leaves the table.
    render({ force = false } = {}) {
        if (!force && this.table.contains(document.activeElement)) {
            this.deferredRender = true;
            return;
        }
        this.deferredRender = false;
        this.table.classList.toggle("editable", this.editable);
        const tbody = this.table.tBodies[0];

        if (!this.points.length) {
            const row = document.createElement("tr");
            const cell = row.insertCell();
            cell.colSpan = 6;
            cell.className = "empty";
            cell.textContent = this.emptyText;
            tbody.replaceChildren(row);
            return;
        }

        tbody.replaceChildren(...this.points.map((point, index) => this.createRow(point, index)));
    }

    createRow(point: Waypoint, index: number) {
        const row = document.createElement("tr");
        row.dataset.index = String(index);
        const [longitude, latitude] = toLngLat(point.x, point.y);
        row.insertCell().textContent = String(index + 1);
        for (const [field, value] of [
            ["lon", longitude.toFixed(6)],
            ["lat", latitude.toFixed(6)],
            ["alt", (point.z * FEET_PER_METER).toFixed(0)],
            ["ref", point.ref ?? ""]
        ]) {
            const cell = row.insertCell();
            cell.dataset.field = field;
            cell.textContent = value;
            if (this.editable) {
                cell.contentEditable = "true";
            }
        }

        const actionsCell = row.insertCell();
        actionsCell.className = "row-actions";
        if (this.editable) {
            actionsCell.append(this.createRowMenu(index));
        }
        return row;
    }

    createRowMenu(index: number) {
        const dropdown = document.createElement("calcite-dropdown");
        dropdown.overlayPositioning = "fixed";
        dropdown.placement = "bottom-end";
        dropdown.scale = "s";
        const trigger = document.createElement("calcite-action");
        trigger.slot = "trigger";
        trigger.icon = "ellipsis";
        trigger.text = `Waypoint ${index + 1} actions`;
        trigger.scale = "s";
        const group = document.createElement("calcite-dropdown-group");
        group.selectionMode = "none";
        const last = this.points.length - 1;
        for (const { op, text, icon } of rowActions) {
            const item = document.createElement("calcite-dropdown-item");
            item.dataset.op = op;
            item.iconStart = icon;
            item.textContent = text;
            item.disabled = (op === "up" && index === 0)
                || (op === "down" && index === last)
                || (op === "delete" && this.points.length <= 2);
            group.append(item);
        }
        dropdown.append(trigger, group);
        return dropdown;
    }

    applyRowAction(index: number, op: string) {
        const points = this.points;
        if (op === "insert") {
            points.splice(index + 1, 0, insertedPoint(points, index));
        } else if (op === "up" && index > 0) {
            [points[index - 1], points[index]] = [points[index], points[index - 1]];
        } else if (op === "down" && index < points.length - 1) {
            [points[index], points[index + 1]] = [points[index + 1], points[index]];
        } else if (op === "delete" && points.length > 2) {
            points.splice(index, 1);
        } else {
            return;
        }
        this.render({ force: true });
        this.onChange("structure");
    }

    handleInput(event: Event) {
        const cell = event.target instanceof Element && event.target.closest<HTMLTableCellElement>("td[data-field]");
        if (!cell) {
            return;
        }
        const point = this.points[Number(cell.parentElement?.dataset.index)];
        if (!point) {
            throw new Error("The edited table row has no matching waypoint.");
        }
        const field = cell.dataset.field;
        const text = cell.textContent.trim();
        if (field === "ref") {
            point.ref = text;
            this.onChange("values");
            return;
        }

        if (field !== "lon" && field !== "lat" && field !== "alt") {
            throw new Error(`Unknown waypoint field: ${field}.`);
        }
        const { min, max, message } = fields[field];
        const value = Number(text);
        const valid = text !== "" && Number.isFinite(value) && value >= min && value <= max;
        cell.classList.toggle("invalid", !valid);
        cell.title = valid ? "" : message;
        if (!valid) {
            return;
        }

        if (field === "alt") {
            point.z = value / FEET_PER_METER;
        } else {
            let [longitude, latitude] = toLngLat(point.x, point.y);
            if (field === "lon") {
                longitude = value;
            } else {
                latitude = value;
            }
            [point.x, point.y] = toXY(longitude, latitude);
        }
        this.onChange("values");
    }
}

function insertedPoint(points: Waypoint[], index: number): Waypoint {
    const current = points[index];
    const next = points[index + 1] ?? (index > 0
        ? extend(current, points[index - 1])
        : { x: current.x + 1000, y: current.y, z: current.z });
    return {
        x: (current.x + next.x) / 2,
        y: (current.y + next.y) / 2,
        z: (current.z + next.z) / 2,
        ref: ""
    };
}

function extend(point: Waypoint, previous: Waypoint) {
    return { x: 2 * point.x - previous.x, y: 2 * point.y - previous.y, z: point.z };
}
