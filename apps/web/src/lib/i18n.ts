import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import pt from "../locales/pt.json";
import en from "../locales/en.json";

const savedLng = typeof window !== "undefined" ? localStorage.getItem("inspev_lng") : null;
const defaultLng = savedLng || (typeof navigator !== "undefined" && navigator.language.startsWith("pt") ? "pt" : "en");

void i18n.use(initReactI18next).init({
  resources: {
    pt: { translation: pt },
    en: { translation: en },
  },
  lng: defaultLng,
  fallbackLng: "pt",
  interpolation: {
    escapeValue: false,
  },
});

export function setLanguage(lng: "pt" | "en") {
  void i18n.changeLanguage(lng);
  if (typeof window !== "undefined") {
    localStorage.setItem("inspev_lng", lng);
  }
}

export default i18n;
