# Licensing

This document records the licensing constraints relevant to developing, using, and distributing Volvelle with its Ludii dependency. It is an engineering policy, not legal advice. The license texts and the actual distribution model control; seek qualified legal advice when a distribution decision is uncertain.

## Volvelle

The Volvelle project declares **AGPL-3.0-only** in `client/package.json`; the corresponding license text is in `client/LICENSE`. Volvelle's own source and distribution obligations are governed by that license and any applicable notices for third-party components.

The AGPL does not automatically relicense every separately licensed dependency. Its section 13 contains a specific permission for combining an AGPL-covered work with a work under GNU GPL version 3; that provision is not a general permission to relicense or modify material under CC BY-NC-ND. Conversely, putting software in separate JARs or processes, or communicating over JSON-RPC, does not by itself establish that a combined distribution is legally an aggregate rather than a combined or derivative work. Do not infer licensing compatibility solely from the technical integration boundary.

## Ludii

The pinned Ludii 1.3.14 player and its source archive identify Ludii as **Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International (CC BY-NC-ND 4.0)**. The [official Ludii downloads page](https://ludii.games/download.php) states this license. The [Creative Commons license deed](https://creativecommons.org/licenses/by-nc-nd/4.0/) and [legal code](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode) are authoritative for its terms.

In outline, CC BY-NC-ND 4.0 permits sharing the unadapted material for non-commercial purposes with attribution and permits making and reproducing adaptations for non-commercial purposes, but does not grant permission to share adapted material. Its definition of NonCommercial is based on whether the use is primarily intended for or directed toward commercial advantage or monetary compensation. An academic or non-commercial project description is relevant context, but is not by itself a legal determination about every use or distribution.

The license notice in the supplied Ludii source archive identifies Cameron Browne as the contact for permission to distribute modified forms. The current [Ludii portal](https://ludii.games/download.php) lists `cameron.browne@maastrichtuniversity.nl` and `ludii.games@gmail.com` as contact addresses. Obtain explicit written permission or another license grant from the relevant rights holder before distributing a modified Ludii source archive, patch, or binary.

The Ludii JAR also contains license notices for third-party components. Those notices continue to apply to their respective components and must be reviewed separately when packaging or redistributing the dependency.

## Project policy

- Use the unmodified, pinned Ludii distribution by default, and comply with its non-commercial and attribution conditions.
- Do not distribute a modified Ludii build, source fork, or patch without prior permission covering the intended modification and distribution.
- Prefer requesting an upstream change or written permission before deciding that a Ludii modification is necessary.
- Do not assume that Volvelle's AGPL-3.0-only license replaces, absorbs, or resolves the terms governing Ludii.
- Review the exact contents of every release, including the Ludii binary and third-party notices, before redistribution. If the combined distribution's licensing status is uncertain, obtain legal review rather than relying on the process or IPC boundary.

## References

- [Ludii downloads and license statement](https://ludii.games/download.php)
- [Creative Commons BY-NC-ND 4.0 deed](https://creativecommons.org/licenses/by-nc-nd/4.0/)
- [Creative Commons BY-NC-ND 4.0 legal code](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode)
- [GNU Affero General Public License, version 3](https://www.gnu.org/licenses/agpl-3.0.html)
