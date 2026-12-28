extends Node3D
# A jointed 3D grappler. Poses are joint targets in world space; two-bone IK keeps limb lengths constant.

const UPPER_ARM := 0.29
const FOREARM := 0.27
const THIGH := 0.43
const SHIN := 0.43

# hip, chest, head, hand L, hand R, foot L, foot R, front direction, knee spread (x)
var joints: Array[Vector3] = []
var parts := {}
var weave: ImageTexture

func setup(gi: Color, trim: Color, belt: Color, skin: Color, hair: Color) -> void:
	weave = _make_weave()
	var cloth := _material(gi, 0.92, true)
	var trim_mat := _material(trim, 0.85, true)
	var belt_mat := _material(belt, 0.7, true)
	var skin_mat := _material(skin, 0.55, false)
	var hair_mat := _material(hair, 0.8, false)

	var torso := _part("torso", _loft([[-0.21, 0.19, 0.15], [-0.08, 0.18, 0.138], [0.05, 0.16, 0.12], [0.18, 0.172, 0.125], [0.30, 0.2, 0.135], [0.39, 0.212, 0.128], [0.45, 0.17, 0.1], [0.49, 0.09, 0.075], [0.51, 0.06, 0.06]]), cloth)
	_child(torso, _loft([[0.015, 0.166, 0.128], [0.02, 0.177, 0.139], [0.065, 0.175, 0.137], [0.07, 0.164, 0.126]]), belt_mat, Vector3.ZERO, Vector3.ZERO)
	_box(torso, Vector3(0.06, 0.05, 0.04), belt_mat, Vector3(0, 0.04, 0.145), Vector3.ZERO)
	_box(torso, Vector3(0.032, 0.2, 0.012), belt_mat, Vector3(0.04, -0.06, 0.155), Vector3(0.06, 0, 0.25))
	_box(torso, Vector3(0.032, 0.2, 0.012), belt_mat, Vector3(-0.04, -0.06, 0.155), Vector3(0.06, 0, -0.25))
	_box(torso, Vector3(0.04, 0.36, 0.012), trim_mat, Vector3(0.048, 0.25, 0.128), Vector3(0.0, 0.15, -0.24))
	_box(torso, Vector3(0.04, 0.36, 0.012), trim_mat, Vector3(-0.048, 0.25, 0.131), Vector3(0.0, -0.15, 0.24))
	_box(torso, Vector3(0.2, 0.1, 0.01), trim_mat, Vector3(0, 0.31, -0.134), Vector3.ZERO)

	_part("neck", _loft([[-0.04, 0.06, 0.06], [0.05, 0.052, 0.055], [0.16, 0.05, 0.055]]), skin_mat)
	var head := _part("head", _loft([[-0.13, 0.004, 0.004], [-0.122, 0.036, 0.045], [-0.085, 0.06, 0.076], [-0.03, 0.073, 0.09], [0.03, 0.078, 0.097], [0.08, 0.068, 0.085], [0.115, 0.04, 0.05], [0.13, 0.003, 0.003]]), skin_mat)
	_child(head, _loft([[-0.03, 0.074, 0.07], [0.02, 0.085, 0.094], [0.07, 0.08, 0.098], [0.115, 0.052, 0.066], [0.142, 0.004, 0.004]]), hair_mat, Vector3(0, 0.008, -0.022), Vector3(-0.12, 0, 0))
	var white := _material(Color(0.93, 0.93, 0.9), 0.3, false)
	var dark := _material(Color(0.06, 0.04, 0.04), 0.2, false)
	for side in [-1.0, 1.0]:
		_ball(head, 0.014, white, Vector3(side * 0.029, 0.012, 0.085))
		_ball(head, 0.008, dark, Vector3(side * 0.029, 0.012, 0.096))
		_box(head, Vector3(0.032, 0.008, 0.012), hair_mat, Vector3(side * 0.03, 0.036, 0.09), Vector3(0, side * 0.25, side * 0.1))
		_ball(head, 0.02, skin_mat, Vector3(side * 0.078, 0.0, -0.005))
	_box(head, Vector3(0.017, 0.035, 0.024), skin_mat, Vector3(0, -0.01, 0.094), Vector3(-0.25, 0, 0))
	_box(head, Vector3(0.036, 0.006, 0.008), _material(skin.darkened(0.4), 0.6, false), Vector3(0, -0.055, 0.083), Vector3.ZERO)

	for s in ["l", "r"]:
		_part("arm_" + s, _loft([[-0.075, 0.02, 0.02], [-0.05, 0.06, 0.06], [0.0, 0.082, 0.082], [0.1, 0.076, 0.074], [0.29, 0.064, 0.062], [0.32, 0.03, 0.03]]), cloth)
		var fore := _part("fore_" + s, _loft([[-0.04, 0.035, 0.035], [-0.01, 0.062, 0.062], [0.12, 0.066, 0.064], [0.185, 0.066, 0.062], [0.188, 0.04, 0.038]]), cloth)
		_child(fore, _loft([[0.16, 0.036, 0.034], [0.25, 0.027, 0.024], [0.262, 0.036, 0.024], [0.31, 0.043, 0.027], [0.345, 0.036, 0.024], [0.36, 0.004, 0.004]]), skin_mat, Vector3.ZERO, Vector3.ZERO)
		_child(fore, _loft([[0.168, 0.0665, 0.0635], [0.17, 0.069, 0.066], [0.186, 0.069, 0.066], [0.19, 0.06, 0.056]]), trim_mat, Vector3.ZERO, Vector3.ZERO)
		_part("thigh_" + s, _loft([[-0.1, 0.03, 0.03], [-0.06, 0.09, 0.09], [0.03, 0.108, 0.108], [0.2, 0.094, 0.096], [0.43, 0.073, 0.074], [0.47, 0.03, 0.03]]), cloth)
		var shin := _part("shin_" + s, _loft([[-0.04, 0.035, 0.035], [0.0, 0.074, 0.075], [0.1, 0.077, 0.08], [0.33, 0.07, 0.07], [0.333, 0.045, 0.045]]), cloth)
		_child(shin, _loft([[0.3, 0.043, 0.043], [0.4, 0.034, 0.036], [0.45, 0.036, 0.038], [0.47, 0.01, 0.01]]), skin_mat, Vector3.ZERO, Vector3.ZERO)
		_part("foot_" + s, _loft([[-0.075, 0.008, 0.008], [-0.06, 0.03, 0.028], [0.0, 0.034, 0.036], [0.08, 0.042, 0.026], [0.14, 0.044, 0.018], [0.175, 0.03, 0.012], [0.182, 0.004, 0.004]]), skin_mat)

func blend_to(target: Array[Vector3], weight: float) -> void:
	if joints.is_empty():
		joints = target.duplicate()
	for i in target.size():
		joints[i] = joints[i].lerp(target[i], weight)
	_apply()

func _apply() -> void:
	var hip := joints[0]
	var up := (joints[1] - hip).normalized()
	var chest := hip + up * 0.42
	var front := joints[7]
	front -= up * front.dot(up)
	if front.length() < 0.02:
		front = up.cross(Vector3(0.3, 0.1, 1.0))
	front = front.normalized()
	var left := up.cross(front)
	_place("torso", hip, up, front)
	var neck_dir := (joints[2] - chest).normalized()
	_place("neck", chest + up * 0.02, neck_dir, front)
	_place("head", chest + neck_dir * 0.235, (neck_dir + up * 0.4).normalized(), front + neck_dir * 0.15)

	for i in 2:
		var s := "l" if i == 0 else "r"
		var side := 1.0 if i == 0 else -1.0
		var shoulder := chest + left * side * 0.185 - up * 0.03
		var arm := _ik(shoulder, joints[3 + i], UPPER_ARM, FOREARM, shoulder + left * side * 0.55 - up * 0.65 - front * 0.12)
		_place("arm_" + s, shoulder, (arm[0] - shoulder).normalized(), front)
		_place("fore_" + s, arm[0], (arm[1] - arm[0]).normalized(), front)
		var hip_joint := hip + left * side * 0.1 - up * 0.05
		var leg := _ik(hip_joint, joints[5 + i], THIGH, SHIN, hip_joint + front + left * side * joints[8].x)
		_place("thigh_" + s, hip_joint, (leg[0] - hip_joint).normalized(), front)
		var shin_dir := (leg[1] - leg[0]).normalized()
		_place("shin_" + s, leg[0], shin_dir, front)
		var toe := front - shin_dir * front.dot(shin_dir)
		if toe.length() < 0.25:
			toe += up * 0.5 - shin_dir * (up * 0.5).dot(shin_dir)
		_place("foot_" + s, leg[1], toe.normalized(), -shin_dir)

func _ik(from: Vector3, to: Vector3, a: float, b: float, hint: Vector3) -> Array[Vector3]:
	var offset := to - from
	var dist := clampf(offset.length(), absf(a - b) + 0.12, a + b - 0.004)
	var dir := offset.normalized() if offset.length() > 0.001 else Vector3.DOWN
	var along := (a * a - b * b + dist * dist) / (2.0 * dist)
	var height := sqrt(maxf(0.0, a * a - along * along))
	var pole := hint - from
	pole -= dir * pole.dot(dir)
	if pole.length() < 0.001:
		pole = dir.cross(Vector3(0.2, 0.3, 0.9))
	var result: Array[Vector3] = [from + dir * along + pole.normalized() * height, from + dir * dist]
	return result

func _place(part_name: String, origin: Vector3, y: Vector3, forward: Vector3) -> void:
	var x := y.cross(forward)
	if x.length() < 0.01:
		x = y.cross(Vector3(0.7, 0.2, 0.6))
	x = x.normalized()
	var node: Node3D = parts[part_name]
	node.global_transform = Transform3D(Basis(x, y, x.cross(y).normalized()), origin)

func _part(part_name: String, mesh: Mesh, mat: Material) -> MeshInstance3D:
	var node := _child(self, mesh, mat, Vector3.ZERO, Vector3.ZERO)
	parts[part_name] = node
	return node

func _child(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3, rot: Vector3) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = mat
	node.position = pos
	node.rotation = rot
	parent.add_child(node)
	return node

func _box(parent: Node3D, size: Vector3, mat: Material, pos: Vector3, rot: Vector3) -> void:
	var mesh := BoxMesh.new()
	mesh.size = size
	_child(parent, mesh, mat, pos, rot)

func _ball(parent: Node3D, radius: float, mat: Material, pos: Vector3) -> void:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 12
	mesh.rings = 6
	_child(parent, mesh, mat, pos, Vector3.ZERO)

func _material(color: Color, roughness: float, fabric: bool) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = roughness
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.rim_enabled = true
	mat.rim = 0.35 if fabric else 0.2
	mat.rim_tint = 0.6
	if fabric:
		mat.albedo_texture = weave
		mat.uv1_scale = Vector3(7, 7, 1)
	return mat

func _make_weave() -> ImageTexture:
	var image := Image.create_empty(32, 32, false, Image.FORMAT_RGB8)
	for y in 32:
		for x in 32:
			var thread := 0.5 + 0.5 * sin(x * PI / 4.0) * sin((y + (x / 8) * 4) * PI / 4.0)
			var shade := 0.82 + thread * 0.18
			image.set_pixel(x, y, Color(shade, shade, shade))
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)

# Smooth body shape from stacked ellipses: each ring is [height, x radius, z radius].
func _loft(rings: Array) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var segments := 18
	for i in rings.size() - 1:
		for k in segments:
			var quad := [[i, k], [i, k + 1], [i + 1, k + 1], [i, k], [i + 1, k + 1], [i + 1, k]]
			for corner in quad:
				var ring: Array = rings[corner[0]]
				var turn: float = float(corner[1] % segments) / segments * TAU
				var height: float = ring[0]
				var rx: float = ring[1]
				var rz: float = ring[2]
				st.set_uv(Vector2(float(corner[1]) / segments, height * 1.6))
				st.add_vertex(Vector3(cos(turn) * rx, height, sin(turn) * rz))
	st.generate_normals()
	return st.commit()