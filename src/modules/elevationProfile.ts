/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { getElement } from "../dom.js";

await customElements.whenDefined("arcgis-elevation-profile");

export const elevationProfile = getElement("elevation-profile", "arcgis-elevation-profile");
export const elevationProfile3D = getElement("elevation-profile3d", "arcgis-elevation-profile");

for (const profile of [elevationProfile, elevationProfile3D]) {
    profile.analysis.profiles = [
        { type: "ground" },
        { type: "input", id: "MSL", title: "Flight Plan" }
    ];
}

export function setProfileChartVisible(profile: typeof elevationProfile, visible: boolean) {
    profile.hideLegend = !visible;
    profile.hideChart = !visible;
    const reference = profile.referenceElement;
    const view = typeof reference === "string" ? document.getElementById(reference) : reference;
    profile.hidden = !visible || !!view?.inert;
}
