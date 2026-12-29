/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

await customElements.whenDefined("arcgis-elevation-profile");

export const elevationProfile = document.getElementById("elevation-profile");
export const elevationProfile3D = document.getElementById("elevation-profile3d");

for (const profile of [elevationProfile, elevationProfile3D]) {
    profile.profiles = [
        { type: "ground" },
        { type: "input", id: "MSL", title: "Flight Plan" }
    ];
}

export function setProfileChartVisible(profile, visible) {
    profile.hideLegend = !visible;
    profile.hideChart = !visible;
    profile.hidden = !visible || document.getElementById(profile.getAttribute("reference-element")).inert;
}
