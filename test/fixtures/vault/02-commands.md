# 02 Commands

Positions are line:column. Lines are the editor's line numbers (turn on Show line numbers in Source mode). Column counts the characters left of the cursor.
Undo, or recopy the vault, after every case. Exact expected outputs are in the protocol README.

### S1 complete lines with final newline

Select 10:0 to 13:0. Expect: one-click conversion, heading outside.

![[wide.svg]]

![[tall.svg]]
# Heading after the images

### S2 complete lines without final newline

Select 19:0 to 21:13. Expect: one-click conversion, heading outside.

![[wide.svg]]

![[tall.svg]]
# Heading after the images

### S3 image line before a heading

Select 28:0 to 28:13. Expect: one-click conversion, blank line before heading.

![[wide.svg]]
# Heading

### S4 image and newline before a heading

Select 35:0 to 36:0. Expect: same document as S3.

![[wide.svg]]
# Heading

### S5 reversed selection, drag from the second position back to the first

Select 43:13 to 42:0. Expect: one-click conversion.

![[wide.svg]]
![[tall.svg]]

### S6 caption and parentheses

Select 49:0 to 51:42. Expect: one-click conversion, embeds verbatim.

![[square.svg|A caption]]
![](assets/square_(1).svg)
![](https://example.invalid/photo_(1).png)

### M1 prose and images

Select 57:0 to 59:13. Expect: Copy as gallery only.

Trip notes
![[wide.svg]]
![[tall.svg]]

### M2 embed alone inside prose

Select 65:7 to 65:20. Expect: Copy as gallery only.

Before ![[wide.svg]] after

### M3 two embeds on one line

Select 71:0 to 71:27. Expect: Copy as gallery only.

![[wide.svg]] ![[tall.svg]]

### M4 linked image among plain images

Select 77:0 to 79:13. Expect: Copy as gallery only, linked image left out.

![[wide.svg]]
[![Linked square](assets/square.svg)](https://example.invalid/linked)
![[tall.svg]]

### M5 note embed and image

Select 85:0 to 86:13. Expect: Copy as gallery only, image only.

![[sample-note]]
![[wide.svg]]

### N1 note and PDF embeds only

Select 92:0 to 93:15. Expect: neither command.

![[sample-note]]
![[sample.pdf]]

### N2 partial embed

Select 99:0 to 99:8. Expect: neither command.

![[wide.svg]]

### N3 image inside a link, inner embed selected

Select 105:1 to 105:36. Expect: neither command.

[![Linked square](assets/square.svg)](https://example.invalid/linked)

### N4 inside a fence, delimiters outside the selection

Select 112:0 to 112:13. Expect: neither command.

```
![[wide.svg]]
```

### N5 inside a four-backtick fence after an inner three-backtick line

Select 121:0 to 121:13. Expect: neither command.

````
```
![[wide.svg]]
````

### N6 inside a tilde fence

Select 129:0 to 129:13. Expect: neither command.

~~~
![[wide.svg]]
~~~

### N7 inline code

Select 136:1 to 136:14. Expect: neither command.

`![[wide.svg]]`

### N8 escaped embed

Select 142:0 to 142:14. Expect: neither command.

\![[wide.svg]]

### N9 indented code

Select 148:0 to 148:17. Expect: neither command.

    ![[wide.svg]]

### I1 insert mid-line

Put the cursor at 154:3, then run Insert gallery.

abcdef
Following line.

### I2 insert at line start

Put the cursor at 161:0, then run Insert gallery.

abcdef
Following line.

### I3 insert at line end

Put the cursor at 168:6, then run Insert gallery.

abcdef
Following line.

### I4 insert on an empty line

Put the cursor at 176:0, then run Insert gallery.

Line above.

Line below.

### S7 image lines after prices

Select 184:0 to 185:13. Expect: one-click conversion, price line outside.

Prices: $5 and $10
![[wide.svg]]
![[tall.svg]]

### M6 inline math beside an image

Select 191:0 to 191:33. Expect: Copy as gallery only, the image inside the math left out.

$x ![[wide.svg]] y$ ![[tall.svg]]

### M7 escaped dollar

Select 197:0 to 197:20. Expect: Copy as gallery only.

\$x ![[wide.svg]] y$

### N10 images inside inline math

Select 203:0 to 204:26. Expect: neither command.

$x ![[wide.svg]] y$
$x ![](assets/wide.svg) y$

### N11 math across lines in Reading view

Select 211:0 to 211:13. Expect: neither command.

$5 for A
![[wide.svg]]
and 3$ back

### S8 image lines before a list item

Select 219:0 to 220:13. Expect: one-click conversion, price line and list item outside.

Costs $5 and
![[wide.svg]]
![[tall.svg]]
- item $x$

### M8 dollars in other table cells

Select 229:0 to 229:28. Expect: Copy as gallery only.

| a | b | c |
| --- | --- | --- |
| $5 | ![[wide.svg]] | $x$ |

### M9 dollars in autolinks

Select 235:0 to 235:79. Expect: Copy as gallery only.

See <https://example.invalid/$a> ![[wide.svg]] <https://example.invalid/$b> end

### N12 math closing at a line start

Select 242:0 to 242:13. Expect: neither command.

$x
![[wide.svg]]
$

### N13 table row without the header's leading pipe

Select 252:0 to 252:13. Expect: neither command.

| a | b |
| --- | --- |
$x | y
![[wide.svg]]
z$

### M10 dollar in a callout title

Select 259:0 to 261:11. Expect: Copy as gallery only.

> [!note] Prices in $
> ![[wide.svg]]
> Total 10$

### N14 angle brackets that are no autolink

Select 267:0 to 267:40. Expect: neither command.

See <localhost:5001/$x> ![[wide.svg]] y$

### M11 closer after a tab past the list indent

Select 273:0 to 275:5. Expect: Copy as gallery only. The last line holds two spaces, a tab, a space and the dollar.

- $x
  ![[wide.svg]]
  	 $

### N15 callout marker followed by a link

Select 282:2 to 282:15. Expect: neither command.

> [!note](https://example.invalid) Prices in $
> ![[wide.svg]]
> Total 10$

### N16 callout marker after a listed callout title

Select 291:4 to 291:17. Expect: neither command.

- > [!note] a
  > [!tip] Prices in $
  > ![[wide.svg]]
  > Total 10$

### N17 dollar right after the bracket of an email autolink

Select 298:0 to 298:41. Expect: neither command.

See <$a@example.invalid> ![[wide.svg]] y$

### E1 end of file

Keep these as the last lines, with no newline after the embed. Select 304:0 to 304:15 (one-click conversion). After undo, put the cursor at 304:15 and run Insert gallery.

![[square.svg]]