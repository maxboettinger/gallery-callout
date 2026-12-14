# 01 Safety

Run in Reading view and Live Preview. Native cases must get no plugin layout, controls, zoom cursor or viewer.

## Native cases

### A1 mixed prose and images

> [!gallery]
> Trip notes in prose.
> ![[wide.svg]]
> ![[tall.svg]]

### A2 note embed beside an image

> [!gallery]
> ![[sample-note]]
> ![[wide.svg]]

### A3 PDF embed beside an image

> [!gallery]
> ![[sample.pdf]]
> ![[wide.svg]]

### A4 parenthesized URLs in a mixed callout

> [!gallery]
> Prose keeps this callout native.
> ![](assets/square_(1).svg)
> ![](https://example.invalid/photo_(1).png)

### A5 inner gallery inside an outer gallery

> [!gallery]
> Outer prose. The outer callout stays native.
> ![[wide.svg]]
>
> > [!gallery|grid 2]
> > ![[tall.svg]]
> > ![[square.svg]]

### A6 inner carousel beside a PDF

> [!gallery]
> ![[sample.pdf]]
>
> > [!gallery|carousel]
> > ![[wide.svg]]
> > ![[tall.svg]]
> > ![[square.svg]]

## Valid galleries

### B1 linked image between two plain images

> [!gallery]
> ![[wide.svg]]
> [![Linked square](assets/square.svg)](https://example.invalid/linked)
> ![[tall.svg]]

### B2 captioned images

> [!gallery]
> ![[wide.svg|A wide caption]]
> ![[tall.svg|A tall caption]]
> ![[square.svg]]

### B3 filename with balanced parentheses

> [!gallery]
> ![[square_(1).svg]]
> ![](assets/square_(1).svg)
> ![[wide.svg]]

### B4 existing focus attribute

> [!gallery]
> ![[wide.svg]]
> <img src="data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%22200%22%20height%3D%22200%22%3E%3Crect%20width%3D%22200%22%20height%3D%22200%22%20fill%3D%22%239467bd%22/%3E%3Crect%20x%3D%228%22%20y%3D%228%22%20width%3D%22184%22%20height%3D%22184%22%20fill%3D%22none%22%20stroke%3D%22%23000%22%20stroke-width%3D%228%22/%3E%3C/svg%3E" alt="Preset focus image" tabindex="-1">
> ![[tall.svg]]

### B5 broken image (file exists, cannot decode)

> [!gallery]
> ![[wide.svg]]
> ![[broken.svg]]
> ![[tall.svg]]

### B6 blank quoted lines between images

> [!gallery]
> ![[wide.svg]]
>
> ![[tall.svg]]
>
> ![[square.svg]]

## Missing files (intentional, targets start with missing-)

### C1 unresolved wiki embed between images

> [!gallery]
> ![[wide.svg]]
> ![[missing-image.png]]
> ![[tall.svg]]

### C2 unresolved Markdown image in a mixed callout

> [!gallery]
> Prose.
> ![](assets/missing-image_(1).png)

### C3 lone unresolved embed

> [!gallery]
> ![[missing-lone.png]]
