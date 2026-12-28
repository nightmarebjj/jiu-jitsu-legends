extends RefCounted
# Grappling poses. Ground poses use one shared frame: the bottom fighter's head points to -x, the top fighter arrives from +x.
# Order: hip, chest, head, hand L, hand R, foot L, foot R, front, (knee spread, 0, 0).

static func make(hip: Vector3, chest: Vector3, head: Vector3, hl: Vector3, hr: Vector3, fl: Vector3, fr: Vector3, front: Vector3, spread: float) -> Array[Vector3]:
	var pose: Array[Vector3] = [hip, chest, head, hl, hr, fl, fr, front, Vector3(spread, 0, 0)]
	return pose

# Returns [bottom, top].
static func ground(kind: String) -> Array:
	var up := Vector3.UP
	match kind:
		"closed guard":
			return [
				make(Vector3(0, 0.17, 0), Vector3(-0.42, 0.2, 0), Vector3(-0.68, 0.3, 0), Vector3(-0.03, 0.62, -0.15), Vector3(-0.03, 0.62, 0.15), Vector3(0.62, 0.52, 0.05), Vector3(0.66, 0.5, -0.05), up, 1.5),
				make(Vector3(0.4, 0.42, 0), Vector3(0.14, 0.75, 0), Vector3(-0.05, 0.95, 0), Vector3(-0.2, 0.34, 0.14), Vector3(-0.2, 0.34, -0.14), Vector3(0.86, 0.07, 0.24), Vector3(0.86, 0.07, -0.24), Vector3.LEFT, 0.4)]
		"open guard":
			return [
				make(Vector3(0, 0.17, 0), Vector3(-0.4, 0.27, 0), Vector3(-0.63, 0.42, 0), Vector3(0.05, 0.5, -0.26), Vector3(0.05, 0.5, 0.26), Vector3(0.52, 0.68, -0.18), Vector3(0.52, 0.68, 0.18), up, 0.7),
				make(Vector3(0.8, 0.74, 0), Vector3(0.52, 1.07, 0), Vector3(0.34, 1.28, 0), Vector3(0.28, 0.62, 0.27), Vector3(0.28, 0.62, -0.27), Vector3(0.72, 0.07, 0.3), Vector3(1.02, 0.07, -0.26), Vector3.LEFT, 0.35)]
		"half guard":
			return [
				make(Vector3(0, 0.16, 0), Vector3(-0.42, 0.18, 0), Vector3(-0.68, 0.27, -0.05), Vector3(-0.12, 0.62, -0.2), Vector3(-0.1, 0.58, 0.3), Vector3(0.6, 0.2, -0.12), Vector3(0.62, 0.16, 0.1), up, 0.6),
				make(Vector3(0.17, 0.42, 0.1), Vector3(-0.2, 0.58, 0.05), Vector3(-0.42, 0.68, 0.18), Vector3(-0.6, 0.1, 0.36), Vector3(-0.55, 0.14, -0.33), Vector3(0.62, 0.07, 0.5), Vector3(0.82, 0.1, -0.02), Vector3(-0.5, -0.85, 0), 0.7)]
		"side control":
			return [
				make(Vector3(0.02, 0.15, 0), Vector3(-0.4, 0.16, 0), Vector3(-0.67, 0.18, 0), Vector3(-0.32, 0.5, -0.2), Vector3(-0.1, 0.42, 0.28), Vector3(0.55, 0.07, -0.2), Vector3(0.7, 0.07, 0.16), up, 0.25),
				make(Vector3(-0.24, 0.3, 0.56), Vector3(-0.34, 0.45, 0.16), Vector3(-0.4, 0.5, -0.1), Vector3(-0.82, 0.12, -0.1), Vector3(0.02, 0.12, -0.3), Vector3(-0.62, 0.07, 1.12), Vector3(0.22, 0.07, 1.16), Vector3(0, -0.9, -0.4), 0.55)]
		"knee on belly":
			return [
				make(Vector3(0.02, 0.15, 0), Vector3(-0.4, 0.17, 0), Vector3(-0.67, 0.22, 0), Vector3(-0.2, 0.5, -0.18), Vector3(-0.05, 0.42, 0.2), Vector3(0.55, 0.07, -0.2), Vector3(0.68, 0.07, 0.16), up, 0.25),
				make(Vector3(-0.08, 0.66, 0.34), Vector3(-0.2, 1.04, 0.18), Vector3(-0.27, 1.3, 0.06), Vector3(-0.5, 0.46, -0.02), Vector3(0.08, 0.5, -0.04), Vector3(-0.62, 0.07, 0.5), Vector3(0.24, 0.3, 0.42), Vector3(-0.1, -0.3, -1), 0.35)]
		"mount":
			return [
				make(Vector3(0.05, 0.15, 0), Vector3(-0.37, 0.16, 0), Vector3(-0.64, 0.2, 0), Vector3(-0.3, 0.52, -0.2), Vector3(-0.3, 0.52, 0.2), Vector3(0.6, 0.07, -0.17), Vector3(0.6, 0.07, 0.17), up, 0.15),
				make(Vector3(-0.12, 0.45, 0), Vector3(-0.3, 0.83, 0), Vector3(-0.44, 1.06, 0), Vector3(-0.62, 0.34, 0.16), Vector3(-0.62, 0.34, -0.16), Vector3(0.28, 0.07, 0.34), Vector3(0.28, 0.07, -0.34), Vector3.LEFT, 1.0)]
		_: # back control: the top fighter sits behind with both hooks in
			return [
				make(Vector3(0.18, 0.18, 0), Vector3(0.05, 0.58, 0), Vector3(0.08, 0.84, 0), Vector3(0.2, 0.6, -0.08), Vector3(0.22, 0.54, 0.1), Vector3(0.88, 0.07, -0.2), Vector3(0.94, 0.07, 0.18), Vector3.RIGHT, 0.2),
				make(Vector3(-0.17, 0.18, 0), Vector3(-0.24, 0.6, 0.02), Vector3(-0.17, 0.87, 0.14), Vector3(0.18, 0.44, -0.06), Vector3(0.16, 0.62, 0.02), Vector3(0.44, 0.25, -0.13), Vector3(0.44, 0.25, 0.13), Vector3.RIGHT, 1.3)]

# Returns [victim, attacker] for submissions that change the whole body shape, or [] when only the grips change.
static func submission(move: String) -> Array:
	var up := Vector3.UP
	match move:
		"Armbar":
			return [
				make(Vector3(0.02, 0.15, 0), Vector3(-0.4, 0.16, 0), Vector3(-0.67, 0.18, -0.05), Vector3(-0.4, 0.4, 0.1), Vector3(-0.42, 0.52, 0.64), Vector3(0.55, 0.07, -0.2), Vector3(0.6, 0.07, 0.16), up, 0.25),
				make(Vector3(-0.42, 0.18, 0.4), Vector3(-0.42, 0.24, 0.82), Vector3(-0.42, 0.38, 1.05), Vector3(-0.47, 0.54, 0.62), Vector3(-0.37, 0.56, 0.6), Vector3(-0.68, 0.24, -0.3), Vector3(-0.2, 0.26, -0.32), up, 0.12)]
		"Triangle", "Omoplata":
			return [
				make(Vector3(0.56, 0.44, 0), Vector3(0.2, 0.58, 0), Vector3(-0.04, 0.62, 0), Vector3(-0.25, 0.45, 0.02), Vector3(0.0, 0.2, -0.3), Vector3(0.98, 0.07, 0.25), Vector3(0.98, 0.07, -0.25), Vector3(-0.7, -0.6, 0), 0.4),
				make(Vector3(-0.12, 0.24, 0), Vector3(-0.52, 0.2, 0), Vector3(-0.77, 0.32, 0), Vector3(-0.12, 0.7, -0.05), Vector3(-0.14, 0.68, 0.06), Vector3(0.32, 0.8, 0.08), Vector3(0.36, 0.72, -0.08), up, 0.9)]
		"Rear Naked Choke":
			return [
				make(Vector3(0.2, 0.17, 0), Vector3(-0.04, 0.5, 0), Vector3(-0.08, 0.77, 0.02), Vector3(0.12, 0.68, -0.08), Vector3(0.12, 0.62, 0.1), Vector3(0.92, 0.07, -0.24), Vector3(1.0, 0.07, 0.2), Vector3.RIGHT, 0.2),
				make(Vector3(-0.15, 0.17, 0), Vector3(-0.36, 0.52, 0), Vector3(-0.31, 0.79, -0.13), Vector3(-0.2, 0.9, -0.08), Vector3(0.05, 0.66, -0.1), Vector3(0.46, 0.27, -0.1), Vector3(0.46, 0.27, 0.1), Vector3.RIGHT, 1.3)]
	return []

# Standing poses face +x from the fighter's own feet.
static func standing(kind: String) -> Array[Vector3]:
	match kind:
		"shoot":
			return make(Vector3(-0.12, 0.56, 0), Vector3(0.2, 0.8, 0), Vector3(0.38, 0.92, 0.2), Vector3(0.6, 0.6, -0.2), Vector3(0.6, 0.6, 0.2), Vector3(0.18, 0.07, -0.2), Vector3(-0.6, 0.07, 0.2), Vector3(0.8, -0.6, 0), 0.3)
		"clinch":
			return make(Vector3(0, 0.82, 0), Vector3(0.14, 1.21, 0), Vector3(0.25, 1.44, 0.14), Vector3(0.62, 1.2, -0.2), Vector3(0.58, 1.02, 0.2), Vector3(0.22, 0.07, -0.2), Vector3(-0.32, 0.07, 0.22), Vector3.RIGHT, 0.3)
		"resist":
			return make(Vector3(-0.24, 0.72, 0), Vector3(0.05, 1.03, 0), Vector3(0.2, 1.25, -0.14), Vector3(0.52, 0.98, -0.2), Vector3(0.52, 0.9, 0.2), Vector3(-0.1, 0.07, -0.26), Vector3(-0.62, 0.07, 0.26), Vector3(1, -0.3, 0), 0.4)
		"sprawl":
			return make(Vector3(-0.3, 0.5, 0), Vector3(0.08, 0.68, 0), Vector3(0.3, 0.84, 0), Vector3(0.42, 0.3, -0.25), Vector3(0.42, 0.3, 0.25), Vector3(-0.85, 0.07, -0.32), Vector3(-0.9, 0.07, 0.32), Vector3(0.6, -0.8, 0), 0.4)
		"win":
			return make(Vector3(0, 0.88, 0), Vector3(-0.02, 1.3, 0), Vector3(0, 1.58, 0), Vector3(0.1, 1.82, -0.38), Vector3(0.1, 1.82, 0.38), Vector3(0.05, 0.07, -0.17), Vector3(-0.05, 0.07, 0.17), Vector3.RIGHT, 0.2)
		"lose":
			return make(Vector3(0, 0.84, 0), Vector3(0.1, 1.24, 0), Vector3(0.24, 1.44, 0), Vector3(0.2, 0.74, -0.16), Vector3(0.2, 0.74, 0.16), Vector3(0.05, 0.07, -0.16), Vector3(-0.05, 0.07, 0.16), Vector3.RIGHT, 0.2)
	return make(Vector3(0, 0.8, 0), Vector3(0.12, 1.2, 0), Vector3(0.22, 1.44, 0), Vector3(0.52, 1.12, -0.2), Vector3(0.42, 1.0, 0.18), Vector3(0.22, 0.07, -0.2), Vector3(-0.24, 0.07, 0.22), Vector3.RIGHT, 0.3)