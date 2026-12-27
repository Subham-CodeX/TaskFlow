import { useContext } from "react";

import TemplateContext
  from "../context/templateContextBase";

export const useTemplates = () => {
  const context = useContext(
    TemplateContext
  );

  if (!context) {
    throw new Error(
      "useTemplates must be used within TemplateProvider"
    );
  }

  return context;
};