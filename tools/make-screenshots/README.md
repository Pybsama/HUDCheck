# Made-up game screenshots

A small [Godot 4](https://godotengine.org) project that draws random game screens and writes down the true size, colors and place of every piece of text. HUDCheck's text finder is trained and measured with them.

```
godot --path tools/make-screenshots -- --out=C:/shots/train --set=train --first=0 --count=200
godot --path tools/make-screenshots -- --out=C:/shots/test --set=test --first=0 --count=80
```

The two sets use different fonts, so the test score shows how HUDCheck does with fonts it has never seen. The fonts are the ones that come with Windows, so for now this tool only works there. Making it work on Linux and Mac would be a great first contribution.
