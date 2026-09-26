---
name: HushVault
description: A calm local-first private vault for photos and videos.
colors:
  forest: '#10251f'
  forest-deep: '#0b1915'
  forest-soft: '#1d3a30'
  ivory: '#f6f3ed'
  paper: '#ffffff'
  paper-warm: '#efede6'
  brand: '#426f5b'
  primary: '#426f5b'
  brand-dark: '#2d4d3f'
  sage: '#b7ccb9'
  sage-soft: '#e1eae2'
  text: '#17221e'
  muted: '#65716b'
  faint: '#8c9891'
  border: '#d9e0da'
  border-strong: '#bccbc0'
  danger: '#b64940'
  danger-deep: '#8c332c'
  success: '#4c9b68'
  warning: '#b57925'
typography:
  display:
    fontFamily: 'sans-serif'
    fontSize: '32px'
    lineHeight: '38px'
    fontWeight: 700
  headline:
    fontFamily: 'sans-serif'
    fontSize: '24px'
    lineHeight: '30px'
    fontWeight: 700
  title:
    fontFamily: 'sans-serif'
    fontSize: '17px'
    lineHeight: '24px'
    fontWeight: 600
  body:
    fontFamily: 'sans-serif'
    fontSize: '15px'
    lineHeight: '22px'
  data:
    fontFamily: 'sans-serif'
    fontSize: '13px'
    lineHeight: '19px'
  label:
    fontFamily: 'sans-serif'
    fontSize: '11px'
    lineHeight: '14px'
    fontWeight: 600
    letterSpacing: '1.4px'
  button:
    fontFamily: 'sans-serif'
    fontSize: '14px'
    lineHeight: '18px'
    fontWeight: 700
rounded:
  sm: '10px'
  md: '14px'
  lg: '18px'
  card: '18px'
  pill: '999px'
spacing:
  xs: '6px'
  sm: '10px'
  md: '16px'
  lg: '24px'
  xl: '36px'
components:
  button-primary:
    backgroundColor: '{colors.brand-dark}'
    textColor: '#ffffff'
    rounded: '{rounded.pill}'
    height: '52px'
  button-secondary:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.brand-dark}'
    rounded: '{rounded.pill}'
    height: '52px'
  surface-card:
    backgroundColor: '{colors.paper}'
    rounded: '{rounded.card}'
  input:
    backgroundColor: '{colors.paper-warm}'
    textColor: '{colors.text}'
    rounded: '{rounded.sm}'
---

# Design System: HushVault

## Overview

HushVault is a private space for memories that should stay private. The visual
language combines warm ivory surfaces with a deep forest security state. The
experience should feel quiet, trustworthy, and easy to understand at a glance.

The supplied leaf-lock logo is the only brand mark. Use it in the welcome flow,
headers, locked state, empty state, and product documentation. Keep the wordmark
as `HushVault`, with `Vault` highlighted in brand green when space allows.

## Visual direction

- Light screens use ivory backgrounds, white cards, soft gray-green borders, and
  forest or brand-green actions.
- Security states use a deep forest background with ivory type and sage accents.
- Cards are generous, rounded, and lightly elevated. Avoid dense panels and
  decorative gradients.
- Copy is plain and reassuring: state where media is stored, how it is protected,
  and what cloud backup means.
- Use system sans-serif typography throughout. Do not load the retired Oswald or
  Courier Prime pairing.

## Layout

Use a centered content measure of 600px on wide screens with 18px to 24px side
padding on phones. A screen generally follows this order: branded header, title
and supporting copy, grouped content, then the primary action. Touch targets are
at least 44dp.

The vault uses a two-column media grid with rounded tiles. The bottom navigation
has Vault, Photos, and Settings. Filters use a pill tab control. Import remains a
clear floating action so the primary task is visible without hiding the media.

## Components

### Brand mark

Use `BrandMark` with the supplied HushVault logo asset. Standard headers use the
compact mark. Welcome and empty states may use the large mark. On forest surfaces
the mark uses its dark-background presentation.

### Buttons

Primary actions are forest or brand-green filled pills with white text. Secondary
actions use a white surface and a soft border. Ghost actions are reserved for
navigation or alternate paths. Destructive actions use a restrained red outline.
Keep one dominant action per screen.

### Cards and rows

Use `SurfaceCard` for forms, provider choices, and explanatory panels. Use
`SettingRow` for grouped settings with clear labels, values, switches, or a
disclosure affordance. Keep row spacing consistent and let section labels carry
the hierarchy.

### Fields and feedback

Fields use warm paper-gray surfaces, green focus borders, rounded 10px corners,
and a visible show or hide control for secure input. Error and status messages
should be inline and actionable. Never imply that a cloud provider is connected
unless a real configuration exists.

### Locked and detail states

The locked screen and media detail viewer are dark forest surfaces. The lock
screen centers the leaf-lock mark, explains that memories are safe, and provides
biometric unlock when available with a visible password fallback. The detail
viewer keeps the media prominent and puts metadata and actions in a dark sheet.

## Do and do not

- Do reuse the shared HushVault primitives across every screen.
- Do keep security claims truthful and local-first behavior visible.
- Do support loading, empty, error, responsive, and scrolling states.
- Do use the logo asset instead of recreating the mark with text or symbols.
- Do not use the retired Night Archive, manila, brass, lamp, typewriter, or
  archive-folder metaphor in product-facing UI.
- Do not use glass, blur, noisy shadows, or gradient text.
- Do not add enabled controls that do not perform an action.
