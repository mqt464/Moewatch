import { Menu } from '@base-ui/react/menu';
import { ContextMenu } from '@base-ui/react/context-menu';
import type { ComponentProps } from 'react';
import './action-menu.css';

// Context menus share every item, submenu, and popup with the profile menu.
export { Menu, ContextMenu };

type PopupProps = ComponentProps<typeof Menu.Popup> & Pick<ComponentProps<typeof Menu.Positioner>, 'side' | 'align' | 'sideOffset' | 'alignOffset'> & { context?: boolean };

export function MenuPopup({ children, context = false, side = 'bottom', align = 'start', sideOffset = 4, alignOffset, ...props }: PopupProps) {
  const Positioner = context ? ContextMenu.Positioner : Menu.Positioner;
  return <Menu.Portal ref={element => {
    if (!element) return;
    // Floating coordinates use viewport pixels; cancel the app's root CSS zoom.
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    let inheritedZoom = 1;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      inheritedZoom *= Number(getComputedStyle(parent).zoom) || 1;
    }
    element.style.zoom = String(1 / inheritedZoom);
    element.style.fontSize = `${zoom}rem`;
  }}><Positioner className="action-menu-positioner" side={side} align={align} sideOffset={sideOffset} alignOffset={alignOffset} collisionPadding={8}>
    <Menu.Popup {...props} className="action-menu">{children}</Menu.Popup>
  </Positioner></Menu.Portal>;
}
