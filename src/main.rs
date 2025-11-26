use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, post, delete},
    Json, Router,
};
use std::collections::HashMap;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{postgres::PgPoolOptions, PgPool, FromRow};
use tokio::net::TcpListener;
use tower_http::cors::{Any, CorsLayer};
use tracing_subscriber::EnvFilter;
use uuid::Uuid;

// --- Veritabanı Modelleri ---

#[derive(Clone, Debug, Serialize, Deserialize, FromRow)]
struct Room {
    id: Uuid,
    name: String,
    owner_address: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, FromRow)]
struct Note {
    id: Uuid,
    room_id: Uuid,
    author_address: String,
    title: String,
    body: String,
    created_at: DateTime<Utc>,
}

#[derive(Clone)]
struct AppState {
    db: PgPool,
}

#[derive(Deserialize)]
struct CreateRoomRequest {
    name: String,
    owner_address: String,
}

#[derive(Serialize)]
struct CreateRoomResponse {
    room: Room,
}

#[derive(Deserialize)]
struct CreateNoteRequest {
    room_id: Uuid,
    author_address: String,
    title: String,
    body: String,
}

#[derive(Serialize)]
struct CreateNoteResponse {
    note: Note,
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env())
        .init();

    let database_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    
    // Veritabanı Bağlantısı
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await
        .expect("Postgres bağlantısı başarısız");

    let state = AppState { db: pool };

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/api/rooms", post(create_room).get(list_rooms))
        .route("/api/rooms/:room_id", axum::routing::delete(delete_room))
        .route("/api/rooms/:room_id/notes", get(list_notes_in_room))
        .route("/api/notes", post(create_note))
        .with_state(state)
        .layer(cors);

    let addr = "0.0.0.0:3001";
    tracing::info!("listening on {}", addr);

    let listener = TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}

// POST /api/rooms
async fn create_room(
    State(state): State<AppState>,
    Json(payload): Json<CreateRoomRequest>,
) -> Result<Json<CreateRoomResponse>, (StatusCode, String)> {
    let room_id = Uuid::new_v4();
    
    let room = sqlx::query_as!(
        Room,
        "INSERT INTO rooms (id, name, owner_address) VALUES ($1, $2, $3) RETURNING id, name, owner_address",
        room_id,
        payload.name,
        payload.owner_address
    )
    .fetch_one(&state.db)
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(Json(CreateRoomResponse { room }))
}

// GET /api/rooms
async fn list_rooms(State(state): State<AppState>) -> Result<Json<Vec<Room>>, (StatusCode, String)> {
    let rooms = sqlx::query_as!(
        Room,
        "SELECT id, name, owner_address FROM rooms ORDER BY name"
    )
    .fetch_all(&state.db)
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    // DÜZELTME: Json(rooms).into() yerine Ok(Json(rooms))
    Ok(Json(rooms))
}

// DELETE /api/rooms/:room_id?owner_address=0x...
async fn delete_room(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(params): Query<HashMap<String, String>>,
) -> Result<StatusCode, (StatusCode, String)> {
    let owner_address = params.get("owner_address")
        .ok_or_else(|| (StatusCode::BAD_REQUEST, "owner_address parameter required".to_string()))?;

    // Check if room exists and user is the owner
    let room = sqlx::query_as!(
        Room,
        "SELECT id, name, owner_address FROM rooms WHERE id = $1",
        room_id
    )
    .fetch_optional(&state.db)
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    if let Some(room) = room {
        if room.owner_address.to_lowercase() != owner_address.to_lowercase() {
            return Err((StatusCode::FORBIDDEN, "Only room owner can delete the room".to_string()));
        }

        // Delete all notes in the room first (cascade delete)
        sqlx::query!("DELETE FROM notes WHERE room_id = $1", room_id)
            .execute(&state.db)
            .await
            .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

        // Delete the room
        sqlx::query!("DELETE FROM rooms WHERE id = $1", room_id)
            .execute(&state.db)
            .await
            .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

        Ok(StatusCode::NO_CONTENT)
    } else {
        Err((StatusCode::NOT_FOUND, "Room not found".to_string()))
    }
}

// POST /api/notes
async fn create_note(
    State(state): State<AppState>,
    Json(payload): Json<CreateNoteRequest>,
) -> Result<Json<CreateNoteResponse>, (StatusCode, String)> {
    // Önce oda var mı diye bakıyoruz
    let room_exists = sqlx::query!("SELECT id FROM rooms WHERE id = $1", payload.room_id)
        .fetch_optional(&state.db)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    if room_exists.is_none() {
        return Err((StatusCode::NOT_FOUND, "Room not found".to_string()));
    }

    let note_id = Uuid::new_v4();
    let created_at = Utc::now();

    let note = sqlx::query_as!(
        Note,
        "INSERT INTO notes (id, room_id, author_address, title, body, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, room_id, author_address, title, body, created_at",
        note_id,
        payload.room_id,
        payload.author_address,
        payload.title,
        payload.body,
        created_at
    )
    .fetch_one(&state.db)
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(Json(CreateNoteResponse { note }))
}

// GET /api/rooms/:room_id/notes
async fn list_notes_in_room(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
) -> Result<Json<Vec<Note>>, (StatusCode, String)> {
    let notes = sqlx::query_as!(
        Note,
        "SELECT id, room_id, author_address, title, body, created_at FROM notes WHERE room_id = $1 ORDER BY created_at DESC",
        room_id
    )
    .fetch_all(&state.db)
    .await
    .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    // DÜZELTME: Json(notes).into() yerine Ok(Json(notes))
    Ok(Json(notes))
}