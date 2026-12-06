"use client";

/**
 * Skin giao diện cho component UI dùng chung (Dialog, Button).
 *
 *  - "default": palette student/teacher trong globals.css.
 *  - "admin": đang ở trong AdminShellV2. Dialog render qua portal ra ngoài
 *    `.admin-v2`, nên cần context này để biết phải mặc skin admin V3.
 *  - "admin-dialog": bên trong Dialog của admin. Button đổi sang class
 *    `a-btn` (nút mật ong / viền lavender) cho khớp skin V3.
 *
 * Context React vẫn truyền xuyên qua portal, nên không cần đặt dialog
 * vào trong DOM của `.admin-v2`.
 */

import { createContext, useContext, type ReactNode } from "react";

export type UiSkin = "default" | "admin" | "admin-dialog";

const UiSkinContext = createContext<UiSkin>("default");

export function UiSkinProvider({ skin, children }: { skin: UiSkin; children: ReactNode }) {
  return <UiSkinContext.Provider value={skin}>{children}</UiSkinContext.Provider>;
}

export function useUiSkin(): UiSkin {
  return useContext(UiSkinContext);
}
