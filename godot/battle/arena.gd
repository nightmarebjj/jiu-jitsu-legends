extends Node3D
# Championship hall: competition mat, LED boards, tiered crowd, lighting rig and impact effects.

const GOLD := Color(1.0, 0.72, 0.22)
var crowd_mat: ShaderMaterial
var excitement := 0.0
var dust: CPUParticles3D
var confetti: CPUParticles3D
var ring: MeshInstance3D
var ring_mat: StandardMaterial3D
var ring_age := 9.0
var flash: OmniLight3D

func _ready() -> void:
	_lighting()
	_mat()
	_boards()
	_crowd()
	_rig()
	_effects()

func _process(delta: float) -> void:
	excitement = move_toward(excitement, 0.12, delta * 0.35)
	crowd_mat.set_shader_parameter("excitement", excitement)
	flash.light_energy = move_toward(flash.light_energy, 0.0, delta * 14.0)
	ring_age += delta
	ring.visible = ring_age < 0.5
	if ring.visible:
		var grow := 0.4 + ring_age * 4.5
		ring.scale = Vector3(grow, 1, grow)
		ring_mat.albedo_color.a = 0.7 * (1.0 - ring_age / 0.5)

func impact(at: Vector3, power: float) -> void:
	dust.global_position = at + Vector3(0, 0.1, 0)
	dust.amount = 18 if power < 0.7 else 40
	dust.restart()
	excitement = maxf(excitement, power)
	if power >= 0.7:
		ring.global_position = at + Vector3(0, 0.06, 0)
		ring_age = 0.0
		flash.global_position = at + Vector3(0, 1.4, 0.6)
		flash.light_energy = 5.0

func celebrate() -> void:
	excitement = 2.2
	confetti.restart()

func _lighting() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.012, 0.014, 0.022)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.52, 0.58, 0.72)
	env.ambient_light_energy = 0.4
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	env.glow_intensity = 0.55
	env.glow_hdr_threshold = 1.05
	env.fog_enabled = true
	env.fog_light_color = Color(0.03, 0.035, 0.06)
	env.fog_density = 0.018
	var world := WorldEnvironment.new()
	world.environment = env
	add_child(world)

	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-62, 28, 0)
	key.light_color = Color(1.0, 0.95, 0.86)
	key.light_energy = 0.8
	key.shadow_enabled = true
	key.shadow_blur = 1.6
	key.directional_shadow_max_distance = 22.0
	key.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	add_child(key)
	for item in [[Vector3(-7, 5, -4), Color(1.0, 0.36, 0.24)], [Vector3(7, 5, -4), Color(0.3, 0.55, 1.0)]]:
		var rim := OmniLight3D.new()
		rim.position = item[0]
		rim.light_color = item[1]
		rim.light_energy = 2.2
		rim.omni_range = 13.0
		add_child(rim)

func _mat() -> void:
	var image := Image.create_empty(1024, 640, false, Image.FORMAT_RGB8)
	image.fill(Color(0.11, 0.13, 0.17))
	var border := Color(0.6, 0.38, 0.12)
	image.fill_rect(Rect2i(64, 64, 896, 512), border)
	image.fill_rect(Rect2i(128, 128, 768, 384), Color(0.1, 0.17, 0.29))
	for tx in 16:
		for ty in 10:
			if (tx + ty) % 2 == 0:
				var tile := Rect2i(tx * 64, ty * 64, 64, 64)
				image.fill_rect(tile, image.get_pixel(tx * 64 + 30, ty * 64 + 30).lightened(0.045))
	for x in 17:
		image.fill_rect(Rect2i(mini(x * 64, 1022), 0, 2, 640), Color(0.05, 0.07, 0.11))
	for y in 11:
		image.fill_rect(Rect2i(0, mini(y * 64, 638), 1024, 2), Color(0.05, 0.07, 0.11))
	image.generate_mipmaps()
	var surface := StandardMaterial3D.new()
	surface.albedo_texture = ImageTexture.create_from_image(image)
	surface.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	surface.roughness = 0.62
	var plane := PlaneMesh.new()
	plane.size = Vector2(16, 10)
	_mesh(plane, surface, Vector3(0, 0.0, 0))
	_box(Vector3(16.4, 0.4, 10.4), Vector3(0, -0.215, 0), _plain(Color(0.05, 0.06, 0.08), 0.8))
	_box(Vector3(70, 0.1, 60), Vector3(0, -0.45, 0), _plain(Color(0.035, 0.04, 0.055), 0.35))
	var circle := TorusMesh.new()
	circle.inner_radius = 1.52
	circle.outer_radius = 1.58
	circle.rings = 64
	_mesh(circle, _plain(Color(0.55, 0.6, 0.68), 0.7), Vector3(0, -0.02, 0))
	var logo := _label("JJ LEGENDS", 110, Color(0.7, 0.74, 0.8, 0.45), Vector3(0, 0.014, 0))
	logo.rotation_degrees.x = -90
	logo.shaded = true

func _boards() -> void:
	var dark := _plain(Color(0.03, 0.035, 0.05), 0.4)
	var strip := _glow(GOLD, 1.6)
	_box(Vector3(18, 0.85, 0.16), Vector3(0, 0.0, -6.6), dark)
	_box(Vector3(18, 0.05, 0.18), Vector3(0, 0.44, -6.6), strip)
	for x in [-5.6, 0.0, 5.6]:
		_label("JIU-JITSU LEGENDS", 88, Color(1.0, 0.76, 0.32), Vector3(x, 0.05, -6.5))
	for side in [-1.0, 1.0]:
		_box(Vector3(0.16, 0.85, 11), Vector3(side * 9.6, 0.0, -1), dark)
		_box(Vector3(0.18, 0.05, 11), Vector3(side * 9.6, 0.44, -1), _glow(Color(1.0, 0.25, 0.18) if side < 0 else Color(0.25, 0.5, 1.0), 1.8))

func _crowd() -> void:
	var shader := Shader.new()
	shader.code = "shader_type spatial;\nrender_mode diffuse_lambert, specular_disabled;\nuniform float excitement = 0.1;\nvarying vec3 tint;\nvoid vertex(){ float p = INSTANCE_CUSTOM.x * 6.283; VERTEX.y += abs(sin(TIME * (3.0 + INSTANCE_CUSTOM.y * 3.0) + p)) * excitement * 0.22; VERTEX.x += sin(TIME * 1.3 + p) * 0.025; tint = COLOR.rgb; }\nvoid fragment(){ ALBEDO = tint * tint * 0.55; ROUGHNESS = 1.0; }"
	crowd_mat = ShaderMaterial.new()
	crowd_mat.shader = shader
	var spots: Array[Transform3D] = []
	var step_mat := _plain(Color(0.055, 0.06, 0.085), 0.9)
	for row in 9:
		var height := 0.1 + row * 0.62
		var z := -8.2 - row * 0.95
		_box(Vector3(30, 0.62, 0.95), Vector3(0, height - 0.6, z), step_mat)
		for i in 50:
			spots.append(Transform3D(Basis(), Vector3(-14.4 + i * 0.59 + randf_range(-0.1, 0.1), height, z)))
		for side in [-1.0, 1.0]:
			var x: float = side * (11.2 + row * 0.95)
			_box(Vector3(0.95, 0.62, 15), Vector3(x, height - 0.6, 0.5), step_mat)
			for i in 24:
				spots.append(Transform3D(Basis(Vector3.UP, -side * PI / 2.0), Vector3(x, height, -6.6 + i * 0.6 + randf_range(-0.1, 0.1))))
	var body := CapsuleMesh.new()
	body.radius = 0.19
	body.height = 0.78
	body.radial_segments = 8
	body.rings = 2
	var head := SphereMesh.new()
	head.radius = 0.115
	head.height = 0.25
	head.radial_segments = 8
	head.rings = 5
	var shirts := [Color(0.55, 0.12, 0.1), Color(0.1, 0.2, 0.48), Color(0.5, 0.5, 0.52), Color(0.09, 0.1, 0.13), Color(0.55, 0.38, 0.1), Color(0.15, 0.32, 0.24)]
	var skins := [Color(0.62, 0.42, 0.3), Color(0.38, 0.24, 0.16), Color(0.7, 0.5, 0.38), Color(0.24, 0.15, 0.1)]
	_multi(body, spots, 0.36, shirts)
	_multi(head, spots, 0.86, skins)

func _multi(mesh: Mesh, spots: Array[Transform3D], lift: float, colors: Array) -> void:
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.use_colors = true
	multi.use_custom_data = true
	multi.mesh = mesh
	multi.instance_count = spots.size()
	for i in spots.size():
		multi.set_instance_transform(i, spots[i].translated(Vector3(0, lift, 0)))
		var pick: Color = colors[(i * 7 + i / 5) % colors.size()]
		multi.set_instance_color(i, pick)
		# Body and head share the same rhythm.
		multi.set_instance_custom_data(i, Color(fmod(i * 0.618, 1.0), fmod(i * 0.377, 1.0), 0, 0))
	var node := MultiMeshInstance3D.new()
	node.multimesh = multi
	node.material_override = crowd_mat
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(node)

func _rig() -> void:
	var metal := _plain(Color(0.12, 0.13, 0.16), 0.4)
	var beam := StandardMaterial3D.new()
	beam.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	beam.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	beam.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	beam.cull_mode = BaseMaterial3D.CULL_DISABLED
	beam.albedo_color = Color(0.5, 0.62, 0.9, 0.028)
	for z in [-5.0, -1.0]:
		_box(Vector3(17, 0.14, 0.14), Vector3(0, 7.4, z), metal)
		_box(Vector3(17, 0.14, 0.14), Vector3(0, 7.8, z), metal)
		for i in 6:
			var x := -7.5 + i * 3.0
			_box(Vector3(0.34, 0.3, 0.34), Vector3(x, 7.15, z), metal)
			_box(Vector3(0.26, 0.04, 0.26), Vector3(x, 6.98, z), _glow(Color(1.0, 0.93, 0.78), 3.0))
			if z < -2.0:
				var cone := CylinderMesh.new()
				cone.top_radius = 0.12
				cone.bottom_radius = 1.25
				cone.height = 7.0
				cone.cap_top = false
				cone.cap_bottom = false
				_mesh(cone, beam, Vector3(x, 3.5, z)).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func _effects() -> void:
	dust = _particles(Color(0.85, 0.88, 0.95, 0.5), 0.05, 0.75)
	dust.direction = Vector3.UP
	dust.spread = 80.0
	dust.initial_velocity_min = 0.8
	dust.initial_velocity_max = 2.8
	dust.gravity = Vector3(0, -3.5, 0)
	confetti = _particles(Color.WHITE, 0.07, 4.5)
	confetti.amount = 160
	confetti.position = Vector3(0, 6.5, 0)
	confetti.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	confetti.emission_box_extents = Vector3(6, 0.5, 3)
	confetti.explosiveness = 0.5
	confetti.gravity = Vector3(0, -1.6, 0)
	confetti.angular_velocity_max = 300.0
	var colors := Gradient.new()
	colors.set_color(0, Color(1.0, 0.7, 0.2))
	colors.set_color(1, Color(0.95, 0.95, 1.0))
	confetti.color_initial_ramp = colors
	var torus := TorusMesh.new()
	torus.inner_radius = 0.93
	torus.outer_radius = 1.0
	torus.rings = 48
	ring_mat = _glow(Color(0.9, 0.95, 1.0), 1.0)
	ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	ring = _mesh(torus, ring_mat, Vector3.ZERO)
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ring.visible = false
	flash = OmniLight3D.new()
	flash.omni_range = 7.0
	flash.light_energy = 0.0
	add_child(flash)

func _particles(color: Color, size: float, life: float) -> CPUParticles3D:
	var p := CPUParticles3D.new()
	var quad := QuadMesh.new()
	quad.size = Vector2(size, size)
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.vertex_color_use_as_albedo = true
	mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	quad.material = mat
	p.mesh = quad
	p.color = color
	p.lifetime = life
	p.one_shot = true
	p.emitting = false
	p.explosiveness = 0.95
	add_child(p)
	return p

func _plain(color: Color, roughness: float) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = roughness
	return mat

func _glow(color: Color, energy: float) -> StandardMaterial3D:
	var mat := _plain(color, 0.5)
	mat.emission_enabled = true
	mat.emission = color
	mat.emission_energy_multiplier = energy
	return mat

func _box(size: Vector3, pos: Vector3, mat: Material) -> void:
	var mesh := BoxMesh.new()
	mesh.size = size
	_mesh(mesh, mat, pos)

func _mesh(mesh: Mesh, mat: Material, pos: Vector3) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = mat
	node.position = pos
	add_child(node)
	return node

func _label(text: String, size: int, color: Color, pos: Vector3) -> Label3D:
	var label := Label3D.new()
	var font := FontFile.new()
	font.data = FileAccess.get_file_as_bytes("res://font.ttf")
	label.font = font
	label.text = text
	label.font_size = size
	label.outline_size = 0
	label.pixel_size = 0.005
	label.modulate = color
	label.position = pos
	add_child(label)
	return label