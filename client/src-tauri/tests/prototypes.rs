mod support;

use volvelle_lib::features::variants::materialization::{
    GameMetadata, KindOfOriginDefinitionInLudiiInspection, OriginDefinitionInLudiiInspection,
    ResponseOfLudiiGameCompilation, ResponseOfLudiiGameInspection, ServiceForLudiiGame,
};

use volvelle_lib::features::{
    projects::operations::create_project,
    prototypes::{
        errors::ErrorOfPrototype,
        operations::{
            create_prototype_for_project, delete_prototype, get_prototype,
            list_prototypes_of_project, update_prototype,
        },
    },
};

#[derive(Debug, Clone, Copy, Default)]
struct NoOptionsLudiiService;

impl ServiceForLudiiGame for NoOptionsLudiiService {
    fn inspect_game(
        &self,
        _content_of_source: &str,
    ) -> Result<ResponseOfLudiiGameInspection, String> {
        Ok(ResponseOfLudiiGameInspection {
            metadata_of_game: GameMetadata::default(),
            default_options_in_effect: Vec::new(),
            categories_of_options: Vec::new(),
            origin_definitions: vec![OriginDefinitionInLudiiInspection {
                kind: KindOfOriginDefinitionInLudiiInspection::DefaultGame,
                display_name: "Default game".to_owned(),
                index_of_declaration: 0,
                priority: 0,
                categories: Vec::new(),
            }],
        })
    }

    fn compile_game(
        &self,
        _content_of_source: &str,
        settings_of_options: &[String],
    ) -> Result<ResponseOfLudiiGameCompilation, String> {
        Ok(ResponseOfLudiiGameCompilation {
            success_of_compilation: true,
            options_of_request: settings_of_options.to_vec(),
            options_in_effect: Vec::new(),
            metadata_of_game: Some(GameMetadata::default()),
            diagnostics: Vec::new(),
        })
    }
}

#[tokio::test]
async fn creates_lists_updates_and_deletes_prototypes() {
    let (_directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Chess", "Project notes")
        .await
        .unwrap();
    let content = "  (game \"Chess\")\n";

    let prototype = create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *project.id(),
        "First version",
        "Prototype notes",
        "Chess.lud",
        content,
    )
    .await
    .unwrap();

    assert_eq!(prototype.name_of_source_file().as_ref(), "Chess.lud");
    assert_eq!(prototype.content().as_ref(), content);
    assert_eq!(
        list_prototypes_of_project(&database, *project.id())
            .await
            .unwrap()
            .len(),
        1
    );

    let updated = update_prototype(
        &database,
        *project.id(),
        *prototype.id(),
        "Second name",
        "New notes",
        "Chess-revised.lud",
    )
    .await
    .unwrap();
    assert_eq!(updated.name.as_ref(), "Second name");
    assert_eq!(updated.notes.as_ref(), "New notes");

    let restored = get_prototype(&database, *project.id(), *prototype.id())
        .await
        .unwrap();
    assert_eq!(restored.name_of_source_file().as_ref(), "Chess-revised.lud");
    assert_eq!(restored.content().as_ref(), content);

    delete_prototype(&database, *project.id(), *prototype.id())
        .await
        .unwrap();
    assert!(matches!(
        get_prototype(&database, *project.id(), *prototype.id()).await,
        Err(ErrorOfPrototype::PrototypeNotFound)
    ));
}

#[tokio::test]
async fn scopes_prototype_names_to_their_parent_project() {
    let (_directory, database) = support::temporary_database().await;
    let first_project = create_project(&database, "First", "").await.unwrap();
    let second_project = create_project(&database, "Second", "").await.unwrap();

    create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *first_project.id(),
        "Default",
        "",
        "A.lud",
        "(game A)",
    )
    .await
    .unwrap();
    create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *second_project.id(),
        "Default",
        "",
        "B.lud",
        "(game B)",
    )
    .await
    .unwrap();

    assert_eq!(
        list_prototypes_of_project(&database, *first_project.id())
            .await
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        list_prototypes_of_project(&database, *second_project.id())
            .await
            .unwrap()
            .len(),
        1
    );
}

#[tokio::test]
async fn rejects_a_prototype_name_duplicate_within_the_same_project() {
    let (_directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Chess", "").await.unwrap();
    create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *project.id(),
        "Default",
        "",
        "A.lud",
        "(game A)",
    )
    .await
    .unwrap();

    let result = create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *project.id(),
        "default",
        "",
        "B.lud",
        "(game B)",
    )
    .await;
    assert!(matches!(result, Err(ErrorOfPrototype::DuplicateName)));
}

#[tokio::test]
async fn does_not_return_a_prototype_through_the_wrong_project() {
    let (_directory, database) = support::temporary_database().await;
    let first_project = create_project(&database, "First", "").await.unwrap();
    let second_project = create_project(&database, "Second", "").await.unwrap();
    let prototype = create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *first_project.id(),
        "Default",
        "",
        "A.lud",
        "(game A)",
    )
    .await
    .unwrap();

    let result = get_prototype(&database, *second_project.id(), *prototype.id()).await;
    assert!(matches!(result, Err(ErrorOfPrototype::PrototypeNotFound)));
}

#[tokio::test]
async fn parent_project_deletion_cascades_to_prototypes() {
    let (_directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Chess", "").await.unwrap();
    let prototype = create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *project.id(),
        "Default",
        "",
        "Chess.lud",
        "(game Chess)",
    )
    .await
    .unwrap();

    volvelle_lib::features::projects::operations::delete_project(&database, *project.id())
        .await
        .unwrap();

    let count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototypes WHERE id = ?")
        .bind(prototype.id().to_string())
        .fetch_one(&database)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
async fn database_rejects_direct_prototype_content_changes() {
    let (_directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Chess", "").await.unwrap();
    let prototype = create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *project.id(),
        "Default",
        "",
        "Chess.lud",
        "(game Chess)",
    )
    .await
    .unwrap();

    let result = sqlx::query("UPDATE prototypes SET content = ? WHERE id = ?")
        .bind("(game Go)")
        .bind(prototype.id().to_string())
        .execute(&database)
        .await;

    assert!(result.is_err());
    let restored = get_prototype(&database, *project.id(), *prototype.id())
        .await
        .unwrap();
    assert_eq!(restored.content().as_ref(), "(game Chess)");
}

#[tokio::test]
async fn rejects_empty_prototype_content() {
    let (_directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Chess", "").await.unwrap();
    let result = create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *project.id(),
        "Default",
        "",
        "Empty.lud",
        "  ",
    )
    .await;
    assert!(matches!(result, Err(ErrorOfPrototype::RequiredContent)));
}

#[tokio::test]
async fn rejects_creation_for_a_missing_project() {
    let (_directory, database) = support::temporary_database().await;
    let result = create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        volvelle_lib::shared::domain::ids::IdOfProject::new_v4(),
        "Default",
        "",
        "Chess.lud",
        "(game Chess)",
    )
    .await;

    assert!(matches!(result, Err(ErrorOfPrototype::ProjectNotFound)));
}

#[tokio::test]
async fn prototype_summary_does_not_expose_source_content() {
    let (_directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Chess", "").await.unwrap();
    create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *project.id(),
        "Default",
        "Notes",
        "Chess.lud",
        "(game Chess)",
    )
    .await
    .unwrap();

    let summaries = list_prototypes_of_project(&database, *project.id())
        .await
        .unwrap();
    assert_eq!(summaries.len(), 1);
    assert_eq!(summaries[0].name.as_ref(), "Default");
}

#[tokio::test]
async fn persists_normalized_name_of_source_files_on_create_and_update() {
    let (_directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Chess", "").await.unwrap();
    let prototype = create_prototype_for_project(
        &database,
        NoOptionsLudiiService,
        *project.id(),
        "Default",
        "",
        "Chess?.LUD",
        "(game Chess)",
    )
    .await
    .unwrap();

    assert_eq!(prototype.name_of_source_file().as_ref(), "Chess_.lud");

    update_prototype(
        &database,
        *project.id(),
        *prototype.id(),
        "Default",
        "",
        "CON.LUD.",
    )
    .await
    .unwrap();

    let restored = get_prototype(&database, *project.id(), *prototype.id())
        .await
        .unwrap();
    assert_eq!(restored.name_of_source_file().as_ref(), "CON_.lud");
}
