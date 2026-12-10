"use client";

import { createContext, useContext } from "react";

export const ModalContext = createContext<unknown>(null);

export const useModal = () => useContext(ModalContext);
