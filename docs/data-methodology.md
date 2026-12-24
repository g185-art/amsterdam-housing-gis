# How to read AHI data

1. A catalog entry identifies a residence. A floor plan describes a room category. Only a provider-issued unit identifier can identify a physical unit. A missing identifier stays null.
2. The catalog combines recorded public facts with address reference points. Compare recurring monthly costs separately from one-off fees. An advertised starting price is a lower bound. Missing amounts remain unknown.
3. An observation has a source and a check time. An announcement can be a lead without a verified unit. A timeout, blocked request, incomplete page or expired observation cannot establish either availability or a removal.
4. The device extension stores local changes and can show a read-only summary in the same browser profile. A page refresh does not renew the underlying observation. The portfolio build does not attach this feed.
5. Parser regressions use [handwritten examples](../tests/helpers/provider-markup.mjs). Passing those tests says nothing about current vacancies or permission to automate a provider.

[Source register](data-sources.md) · [Limitations](limitations.md)
