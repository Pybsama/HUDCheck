extends Node
## Makes fake game screenshots plus a truth.json that says where every piece of
## text is and how tall its letters really are, measured from the drawn pixels.
##
## godot --path tools/make-screenshots -- --out=<folder> --first=0 --count=40 --set=train

const TRAIN_FONTS := ["arial", "arialbd", "segoeui", "segoeuib", "verdana", "trebucbd", "impact",
	"consola", "georgia", "bahnschrift", "comicbd", "calibri", "calibrib"]
const TEST_FONTS := ["tahoma", "tahomabd", "times", "framd", "corbel", "candarab", "lucon", "ariblk",
	"segoepr", "ebrima", "constanb"]
const PHRASES := ["Ammo: 30", "HP", "100", "30 / 120", "Health", "Level 12", "Press E to open", "Quest updated",
	"Find the old lighthouse", "Inventory", "New Game", "Continue", "Options", "Quit to Desktop", "x3", "+250 XP",
	"Gold 1,204", "Objective: defend the bridge", "SCORE 004500", "WAVE 7", "Reloading...", "Low battery",
	"We should leave before the storm gets here.", "Did you hear that? Something is moving.", "Stamina", "MAP",
	"Hold to skip", "Damage 45-60", "Iron Sword", "Equip", "Drop", "Autosaving", "Mission Failed", "Player 2",
	"12:47", "Checkpoint reached", "Fuel 68%", "Speed 142 km/h", "Settings", "Master Volume", "Apply", "Back",
	"Restores 50 health over 10 seconds", "Requires level 20", "Common", "Legendary", "Sniper Rifle", "Mana",
	"You picked up a rusty key", "Kills 14", "Deaths 3", "Ping 32 ms", "FPS 60", "Day 3", "Wood 45", "Stone 12"]
const TALL := "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789bdfhkl"

var rng := RandomNumberGenerator.new()
var out_dir := ""
var first := 0
var count := 10
var set_name := "train"
var fonts := {}


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		if kv.size() < 2:
			continue
		match kv[0]:
			"out": out_dir = kv[1]
			"first": first = int(kv[1])
			"count": count = int(kv[1])
			"set": set_name = kv[1]
	DirAccess.make_dir_recursive_absolute(out_dir)
	for f in (TRAIN_FONTS if set_name == "train" else TEST_FONTS):
		var ff := FontFile.new()
		if ff.load_dynamic_font("C:/Windows/Fonts/%s.ttf" % f) == OK:
			fonts[f] = ff
	for i in range(first, first + count):
		await make(i)
	get_tree().quit()


func make(index: int) -> void:
	rng.seed = hash("%s-%d" % [set_name, index])
	var size: Vector2i = [Vector2i(1280, 800), Vector2i(1920, 1080), Vector2i(1280, 720), Vector2i(1600, 900)][rng.randi() % 4]
	var kind: String = ["field", "tiles", "busy", "dungeon", "menu", "field"][index % 6]
	if index >= 60:
		kind = ["field", "bricks", "busy", "dungeon", "menu", "city", "tiles", "city"][index % 8]

	var vp := SubViewport.new()
	vp.size = size
	vp.own_world_3d = true
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.msaa_3d = Viewport.MSAA_4X if rng.randf() < 0.5 else Viewport.MSAA_DISABLED
	add_child(vp)
	match kind:
		"field": add_3d(vp, false)
		"dungeon": add_3d(vp, true)
		"city": add_3d(vp, rng.randf() < 0.4, true)
		"bricks": vp.add_child(Painter.new("bricks", size, rng.randi()))
		"tiles": vp.add_child(Painter.new("tiles", size, rng.randi()))
		"busy": vp.add_child(Painter.new("busy", size, rng.randi()))
		"menu": vp.add_child(Painter.new("menu", size, rng.randi()))
	vp.add_child(Painter.new("props", size, rng.randi()))

	var labels_root := Control.new()
	vp.add_child(labels_root)
	var mask := new_mask(size)
	var cal := new_mask(Vector2i(1400, 2400))
	var items: Array[Dictionary] = []
	var taken: Array[Rect2] = []
	var tries := 0
	var want := rng.randi_range(6, 22)
	while items.size() < want and tries < 200:
		tries += 1
		var it := make_label(size, taken, items.size())
		if it.is_empty():
			continue
		if it.panel != null:
			labels_root.add_child(it.panel)
		labels_root.add_child(it.label)
		mask.add_child(it.mask)
		# Calibration: the same font drawn as a single capital and a single small letter.
		for k in 2:
			var c: Label = it.mask.duplicate()
			c.text = ["H", "x"][k]
			c.position = Vector2(20 + (items.size() % 10) * 130 + k * 65, 10 + (items.size() / 10) * 100)
			cal.add_child(c)
			it["cal%d" % k] = Rect2i(Vector2i(c.position) - Vector2i(6, 6), Vector2i(62, 95))
		items.append(it)

	for f in 4:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var shot: Image = vp.get_texture().get_image()
	var mask_img: Image = mask.get_viewport().get_texture().get_image()
	var cal_img: Image = cal.get_viewport().get_texture().get_image()
	labels_root.visible = true
	for it in items:
		it.label.visible = false
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var bare: Image = vp.get_texture().get_image()

	var truth: Array = []
	for it in items:
		var ink := ink_box(mask_img, it.rect)
		if ink.size.x <= 0:
			continue
		var cap := ink_box(cal_img, it.cal0).size.y
		var low := ink_box(cal_img, it.cal1).size.y
		var tall := false
		for ch in it.text:
			if TALL.contains(ch):
				tall = true
		truth.append({"text": it.text, "font": it.font, "font_size": it.font_size,
			"box": [ink.position.x, ink.position.y, ink.size.x, ink.size.y],
			"letter_height": cap if tall else low, "cap": cap, "x": low,
			"outline": it.outline, "on_panel": it.on_panel, "alpha": it.color.a,
			"contrast": true_contrast(bare, mask_img, ink, it)})
	var name := "%s-%04d" % [set_name, index]
	shot.convert(Image.FORMAT_RGB8)
	shot.save_png("%s/%s.png" % [out_dir, name])
	var fa := FileAccess.open("%s/%s.json" % [out_dir, name], FileAccess.WRITE)
	fa.store_string(JSON.stringify({"image": name + ".png", "kind": kind, "size": [size.x, size.y], "text": truth}, "\t"))
	fa.close()
	for n in [vp, mask, cal]:
		(n if n is SubViewport else n.get_viewport()).queue_free()
	await get_tree().process_frame


func new_mask(size: Vector2i) -> Control:
	var vp := SubViewport.new()
	vp.size = size
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(vp)
	var bg := ColorRect.new()
	bg.color = Color.BLACK
	bg.size = size
	vp.add_child(bg)
	return bg


func make_label(size: Vector2i, taken: Array[Rect2], _n: int) -> Dictionary:
	var fname: String = fonts.keys()[rng.randi() % fonts.size()]
	var fs := int(round(exp(rng.randf_range(log(8.0), log(54.0)))))
	var text: String = PHRASES[rng.randi() % PHRASES.size()]
	if rng.randf() < 0.18:
		text = text.to_upper()
	var on_panel := rng.randf() < 0.4
	var dark_panel := rng.randf() < 0.75
	var col: Color
	if on_panel:
		col = Color.from_hsv(rng.randf(), rng.randf_range(0, 0.5), rng.randf_range(0.6, 1.0)) if dark_panel \
			else Color.from_hsv(rng.randf(), rng.randf_range(0, 0.8), rng.randf_range(0.0, 0.4))
	else:
		var r := rng.randf()
		if r < 0.6: col = Color.from_hsv(rng.randf(), rng.randf_range(0, 0.15), rng.randf_range(0.85, 1.0))
		elif r < 0.85: col = Color.from_hsv(rng.randf(), rng.randf_range(0.5, 1.0), rng.randf_range(0.7, 1.0))
		else: col = Color.from_hsv(rng.randf(), rng.randf_range(0, 0.5), rng.randf_range(0.0, 0.25))
	var ls := LabelSettings.new()
	ls.font = fonts[fname]
	ls.font_size = fs
	ls.font_color = col
	var outline := 0
	if not on_panel and rng.randf() < 0.5:
		outline = maxi(2, int(fs * rng.randf_range(0.12, 0.3)))
		ls.outline_size = outline
		ls.outline_color = Color.BLACK if col.get_luminance() > 0.4 else Color.WHITE
	elif rng.randf() < 0.35:
		ls.shadow_color = Color(0, 0, 0, 0.7)
		ls.shadow_offset = Vector2(1, 1) * maxf(1, fs * 0.06)
	var l := Label.new()
	l.text = text
	l.label_settings = ls
	var ms := l.get_minimum_size()
	var pad := Vector2(10, 6)
	if ms.x + 30 > size.x:
		return {}
	var pos := Vector2(rng.randi_range(12, int(size.x - ms.x - 14)), rng.randi_range(8, int(maxf(9, size.y - ms.y - 10))))
	var rect := Rect2(pos, ms)
	for t in taken:
		if t.intersects(rect.grow(14)):
			return {}
	taken.append(rect.grow(6 if not on_panel else 12))
	l.position = pos
	var m := Label.new()
	m.text = text
	var mls := LabelSettings.new()
	mls.font = fonts[fname]
	mls.font_size = fs
	mls.font_color = Color.WHITE
	m.label_settings = mls
	m.position = pos
	var panel: ColorRect = null
	if on_panel:
		panel = ColorRect.new()
		var a := rng.randf_range(0.45, 1.0)
		panel.color = Color.from_hsv(rng.randf(), rng.randf_range(0, 0.6), rng.randf_range(0.03, 0.25), a) if dark_panel \
			else Color.from_hsv(rng.randf(), rng.randf_range(0, 0.25), rng.randf_range(0.75, 1.0), a)
		panel.position = pos - pad
		panel.size = ms + pad * 2
	return {"label": l, "mask": m, "panel": panel, "rect": Rect2i(rect), "text": text, "font": fname,
		"font_size": fs, "outline": outline, "outline_color": ls.outline_color, "on_panel": on_panel, "color": col}


func ink_box(img: Image, r: Rect2i) -> Rect2i:
	var x0 := 99999; var y0 := 99999; var x1 := -1; var y1 := -1
	r = r.intersection(Rect2i(Vector2i.ZERO, img.get_size()))
	for y in range(r.position.y, r.end.y):
		for x in range(r.position.x, r.end.x):
			if img.get_pixel(x, y).r >= 0.5:
				x0 = mini(x0, x); x1 = maxi(x1, x); y0 = mini(y0, y); y1 = maxi(y1, y)
	return Rect2i(x0, y0, x1 - x0 + 1, y1 - y0 + 1) if x1 >= 0 else Rect2i()


func rel_lum(c: Color) -> float:
	var l := c.srgb_to_linear()
	return 0.2126 * l.r + 0.7152 * l.g + 0.0722 * l.b


## WCAG contrast between the text colour and what is right behind it.
func true_contrast(bare: Image, mask_img: Image, ink: Rect2i, it: Dictionary) -> float:
	var a := rel_lum(it.color)
	var b := 0.0
	if it.outline > 0:
		b = rel_lum(it.outline_color)
	else:
		var v: Array[float] = []
		for y in range(ink.position.y, ink.end.y):
			for x in range(ink.position.x, ink.end.x):
				if mask_img.get_pixel(x, y).r < 0.1:
					v.append(rel_lum(bare.get_pixel(x, y)))
		if v.is_empty():
			return 0.0
		v.sort()
		b = v[v.size() / 2]
	return snappedf((maxf(a, b) + 0.05) / (minf(a, b) + 0.05), 0.01)


func add_3d(vp: SubViewport, dark: bool, city := false) -> void:
	var we := WorldEnvironment.new()
	var env := Environment.new()
	if dark:
		env.background_mode = Environment.BG_COLOR
		env.background_color = Color(0.02, 0.02, 0.04)
		env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		env.ambient_light_color = Color(0.25, 0.25, 0.4)
		env.ambient_light_energy = 0.4
	else:
		var sky := Sky.new()
		var psm := ProceduralSkyMaterial.new()
		psm.sky_top_color = Color.from_hsv(rng.randf_range(0.5, 0.7), 0.6, rng.randf_range(0.4, 0.9))
		psm.sky_horizon_color = Color.from_hsv(rng.randf(), 0.25, 0.9)
		sky.sky_material = psm
		env.background_mode = Environment.BG_SKY
		env.sky = sky
	we.environment = env
	vp.add_child(we)
	var cam := Camera3D.new()
	cam.position = Vector3(0, rng.randf_range(2, 7), 14)
	cam.rotation_degrees = Vector3(rng.randf_range(-20, -4), rng.randf_range(-15, 15), 0)
	vp.add_child(cam)
	cam.current = true
	if not dark:
		var sun := DirectionalLight3D.new()
		sun.rotation_degrees = Vector3(rng.randf_range(-70, -25), rng.randf_range(0, 360), 0)
		sun.shadow_enabled = true
		vp.add_child(sun)
	else:
		for i in 5:
			var o := OmniLight3D.new()
			o.position = Vector3(rng.randf_range(-10, 10), rng.randf_range(1, 5), rng.randf_range(-12, 8))
			o.light_color = Color.from_hsv(rng.randf_range(0.02, 0.14), 0.6, 1)
			o.light_energy = rng.randf_range(1, 4)
			o.omni_range = 11
			vp.add_child(o)
	var ground := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(120, 120)
	ground.mesh = pm
	ground.material_override = noisy(rng.randf_range(10, 60))
	vp.add_child(ground)
	for i in rng.randi_range(25, 90):
		var mi := MeshInstance3D.new()
		match rng.randi() % 4:
			0:
				var b := BoxMesh.new()
				b.size = Vector3(rng.randf_range(0.2, 4), rng.randf_range(0.3, 6), rng.randf_range(0.2, 3))
				mi.mesh = b
			1:
				var c := CylinderMesh.new()
				c.top_radius = rng.randf_range(0, 0.8); c.bottom_radius = rng.randf_range(0.1, 1.2); c.height = rng.randf_range(0.5, 6)
				mi.mesh = c
			2: mi.mesh = SphereMesh.new()
			3:
				var p := PrismMesh.new()
				p.size = Vector3(rng.randf_range(0.5, 4), rng.randf_range(0.5, 4), 1)
				mi.mesh = p
		mi.position = Vector3(rng.randf_range(-22, 22), rng.randf_range(0, 2.5), rng.randf_range(-40, 6))
		mi.rotation.y = rng.randf() * TAU
		mi.material_override = windows() if city else noisy(rng.randf_range(0.5, 4))
		vp.add_child(mi)
	# A fence: evenly spaced posts look a lot like letters.
	for i in 40:
		var post := MeshInstance3D.new()
		var b := BoxMesh.new()
		b.size = Vector3(0.12, 1.2, 0.12)
		post.mesh = b
		post.position = Vector3(-10 + i * 0.5, 0.6, -4)
		vp.add_child(post)


## Rows of lit and unlit windows: another thing that looks a lot like text.
func windows() -> StandardMaterial3D:
	var img := Image.create(128, 128, true, Image.FORMAT_RGB8)
	var wall := Color.from_hsv(rng.randf(), rng.randf_range(0, 0.4), rng.randf_range(0.15, 0.7))
	img.fill(wall)
	var nx := rng.randi_range(4, 12)
	var ny := rng.randi_range(4, 12)
	var lit := Color.from_hsv(rng.randf_range(0.08, 0.6), rng.randf_range(0.1, 0.6), rng.randf_range(0.7, 1))
	for j in ny:
		for i in nx:
			var c := lit if rng.randf() < 0.5 else wall.darkened(0.6)
			img.fill_rect(Rect2i(i * 128 / nx + 2, j * 128 / ny + 2, 128 / nx - 4, 128 / ny - 5), c)
	img.generate_mipmaps()
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(img)
	m.uv1_scale = Vector3(rng.randf_range(1, 3), rng.randf_range(1, 3), 1)
	return m


func noisy(uv: float) -> StandardMaterial3D:
	var img := Image.create(128, 128, true, Image.FORMAT_RGB8)
	var n := FastNoiseLite.new()
	n.seed = rng.randi()
	n.frequency = rng.randf_range(0.02, 0.3)
	var a := Color.from_hsv(rng.randf(), rng.randf_range(0.1, 0.8), rng.randf_range(0.2, 0.7))
	var b := a.lightened(rng.randf_range(0.1, 0.5))
	for y in 128:
		for x in 128:
			img.set_pixel(x, y, a.lerp(b, n.get_noise_2d(x, y) * 0.5 + 0.5))
	img.generate_mipmaps()
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(img)
	m.uv1_scale = Vector3.ONE * uv
	return m


## 2D backgrounds, and HUD shapes that are not text (bars, pips, icons, grids).
class Painter extends Control:
	var kind: String
	var area: Vector2i
	var r := RandomNumberGenerator.new()

	func _init(k: String, a: Vector2i, s: int) -> void:
		kind = k
		area = a
		r.seed = s
		size = a

	func hsv(s0: float, s1: float, v0: float, v1: float) -> Color:
		return Color.from_hsv(r.randf(), r.randf_range(s0, s1), r.randf_range(v0, v1))

	func _draw() -> void:
		var s0 := r.seed
		r.seed = s0
		match kind:
			"tiles": tiles()
			"busy": busy()
			"menu": menu()
			"bricks": bricks()
			"props": props()
		r.seed = s0

	func tiles() -> void:
		var pal: Array[Color] = []
		for i in 6: pal.append(hsv(0.2, 0.8, 0.2, 0.8))
		var px := r.randi_range(2, 5)
		var t := px * 16
		var pats: Array = []
		for k in 5:
			var pat: Array[int] = []
			for i in 256: pat.append(0 if r.randf() < 0.75 else 1 + r.randi() % 2)
			pats.append(pat)
		for ty in area.y / t + 1:
			for tx in area.x / t + 1:
				var k := r.randi() % 5
				var c := pal[k % 4]
				draw_rect(Rect2(tx * t, ty * t, t, t), c)
				for i in 256:
					if pats[k][i] > 0:
						draw_rect(Rect2(tx * t + (i % 16) * px, ty * t + (i / 16) * px, px, px), c.darkened(0.2) if pats[k][i] == 1 else c.lightened(0.2))

	func busy() -> void:
		draw_rect(Rect2(Vector2.ZERO, area), hsv(0.2, 0.7, 0.2, 0.6))
		var h := r.randf()
		for i in 9000:
			var p := Vector2(r.randf() * area.x, r.randf() * area.y)
			var c := Color.from_hsv(fposmod(h + r.randf_range(-0.08, 0.08), 1), r.randf_range(0.3, 0.9), r.randf_range(0.1, 0.9))
			var a := r.randf() * TAU
			var l := r.randf_range(4, 34)
			draw_line(p, p + Vector2(cos(a), sin(a)) * l, c, r.randf_range(1, 5))

	func bricks() -> void:
		var wall := hsv(0.1, 0.6, 0.15, 0.7)
		draw_rect(Rect2(Vector2.ZERO, area), wall.darkened(0.5) if r.randf() < 0.6 else wall.lightened(0.5))
		var bh := r.randi_range(10, 40)
		var bw := bh * r.randf_range(1.2, 3.0)
		for j in area.y / bh + 1:
			for i in int(area.x / bw) + 2:
				draw_rect(Rect2((i - 0.5 * (j % 2)) * bw, j * bh, bw - 2, bh - 2), wall.lightened(r.randf_range(-0.12, 0.12)))
		for i in 400:
			var p := Vector2(r.randf() * area.x, r.randf() * area.y)
			draw_circle(p, r.randf_range(1, 7), hsv(0.2, 0.9, 0.1, 0.9))

	func menu() -> void:
		var a := hsv(0.1, 0.7, 0.05, 0.9)
		var b := hsv(0.1, 0.7, 0.05, 0.9)
		for y in area.y: draw_line(Vector2(0, y), Vector2(area.x, y), a.lerp(b, float(y) / area.y), 1.5)
		for i in 5:
			draw_rect(Rect2(r.randf() * area.x, r.randf() * area.y, r.randf_range(80, 500), r.randf_range(40, 400)), hsv(0, 0.6, 0.05, 0.9), r.randf() < 0.6, -1.0 if r.randf() < 0.5 else 2.0)

	func props() -> void:
		for i in r.randi_range(1, 4):
			var p := Vector2(r.randf() * area.x * 0.8, r.randf() * area.y * 0.95)
			var sz := Vector2(r.randf_range(80, 320), r.randf_range(6, 26))
			draw_rect(Rect2(p, sz), Color(0, 0, 0, 0.6))
			draw_rect(Rect2(p + Vector2(2, 2), Vector2(sz.x * r.randf(), sz.y - 4)), hsv(0.6, 1, 0.6, 1))
		if r.randf() < 0.6:
			var p := Vector2(r.randf() * area.x * 0.7, r.randf() * area.y * 0.95)
			var rad := r.randf_range(3, 12)
			var c := hsv(0.5, 1, 0.7, 1)
			for i in r.randi_range(3, 12): draw_circle(p + Vector2(i * rad * 2.6, 0), rad, c, i % 5 != 4, -1.0 if i % 5 != 4 else 1.5)
		if r.randf() < 0.6:
			var p := Vector2(r.randf() * area.x * 0.7, r.randf() * area.y * 0.9)
			var w := r.randf_range(28, 64)
			for i in r.randi_range(4, 9):
				draw_rect(Rect2(p + Vector2(i * (w + 5), 0), Vector2(w, w)), Color(0, 0, 0, 0.45))
				draw_rect(Rect2(p + Vector2(i * (w + 5), 0), Vector2(w, w)), Color(1, 1, 1, 0.6), false, 2)
				draw_colored_polygon(PackedVector2Array([p + Vector2(i * (w + 5) + w * 0.5, w * 0.2), p + Vector2(i * (w + 5) + w * 0.8, w * 0.8), p + Vector2(i * (w + 5) + w * 0.2, w * 0.7)]), hsv(0.3, 1, 0.5, 1))
		if r.randf() < 0.4:
			var p := Vector2(r.randf() * area.x * 0.8, r.randf() * area.y * 0.9)
			for i in r.randi_range(6, 20): draw_line(p + Vector2(i * 7, 0), p + Vector2(i * 7, r.randf_range(10, 14)), Color.WHITE, 2)
