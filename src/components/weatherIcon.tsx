"use client";

import {
  Sun,
  Cloud,
  CloudSun,
  CloudRain,
  CloudDrizzle,
  CloudSnow,
  CloudLightning,
  CloudFog,
} from "lucide-react";

export function renderWeatherIcon(iconType: string, className = "h-5 w-5") {
  switch (iconType) {
    case "sun":
      return <Sun className={`${className} fill-amber-400 text-amber-500 animate-[spin_24s_linear_infinite]`} />;
    case "cloud-sun":
      return <CloudSun className={`${className} text-amber-400`} />;
    case "cloud":
      return <Cloud className={`${className} text-zinc-400`} />;
    case "cloud-fog":
      return <CloudFog className={`${className} text-zinc-400`} />;
    case "cloud-drizzle":
      return <CloudDrizzle className={`${className} text-blue-400`} />;
    case "cloud-rain":
      return <CloudRain className={`${className} text-blue-500`} />;
    case "cloud-snow":
      return <CloudSnow className={`${className} text-sky-300`} />;
    case "cloud-lightning":
      return <CloudLightning className={`${className} text-amber-500`} />;
    default:
      return <Sun className={`${className} fill-amber-400 text-amber-500`} />;
  }
}
