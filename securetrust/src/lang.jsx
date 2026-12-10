import React, { createContext, useContext } from 'react';
import { copy } from './copy';

const LangContext = createContext('en');

export function LangProvider({ lang, children }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

export function useCopy() {
  return copy[useContext(LangContext)] || copy.en;
}
